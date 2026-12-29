import type { SupportedImageFormat } from '../types';

export interface LoadedImageMeta {
  file: File;
  url: string;
  width: number;
  height: number;
}

export function loadImageFile(file: File): Promise<LoadedImageMeta> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        file,
        url,
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read image "${file.name}". Please ensure it is a valid JPG, PNG, or WEBP file.`));
    };
    img.src = url;
  });
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decoding failed.'));
    img.src = src;
  });
}

export function formatToMime(format: SupportedImageFormat): string {
  switch (format) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
  }
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: SupportedImageFormat,
  quality = 92
): Promise<Blob> {
  const mime = formatToMime(format);
  const q = format === 'png' ? undefined : Math.max(0.05, Math.min(1, quality / 100));
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Failed to encode output image.'))),
      mime,
      q
    );
  });
}

/**
 * Applies a real 3x3 unsharp/sharpen convolution kernel directly to ImageData pixels.
 * Amount ranges from 0 (no sharpening) to 100 (crisp sharpening).
 */
export function applySharpen(ctx: CanvasRenderingContext2D, width: number, height: number, amount: number): void {
  if (amount <= 0 || width < 3 || height < 3) return;
  const k = Math.min(1, amount / 100) * 0.9; // gentle controlled sharpness to avoid halos
  const srcData = ctx.getImageData(0, 0, width, height);
  const dstData = ctx.createImageData(width, height);
  const src = srcData.data;
  const dst = dstData.data;

  // Kernel:
  //  0   -k   0
  // -k  1+4k -k
  //  0   -k   0
  const center = 1 + 4 * k;
  const rowStride = width * 4;

  dst.set(src);

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * rowStride;
    for (let x = 1; x < width - 1; x++) {
      const i = rowOff + x * 4;
      const top = i - rowStride;
      const bot = i + rowStride;
      const left = i - 4;
      const right = i + 4;

      dst[i] = clampByte(src[i] * center - k * (src[top] + src[bot] + src[left] + src[right]));
      dst[i + 1] = clampByte(
        src[i + 1] * center - k * (src[top + 1] + src[bot + 1] + src[left + 1] + src[right + 1])
      );
      dst[i + 2] = clampByte(
        src[i + 2] * center - k * (src[top + 2] + src[bot + 2] + src[left + 2] + src[right + 2])
      );
      dst[i + 3] = src[i + 3];
    }
  }

  ctx.putImageData(dstData, 0, 0);
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Compresses an image canvas to approach a target file size in bytes using binary search on quality,
 * falling back to slight dimension scaling if quality floor alone cannot meet a very tight target.
 */
export async function compressToTargetSize(
  img: HTMLImageElement,
  targetBytes: number,
  preferredFormat: SupportedImageFormat
): Promise<{ blob: Blob; qualityUsed: number; width: number; height: number }> {
  const format: SupportedImageFormat = preferredFormat === 'png' ? 'jpeg' : preferredFormat;
  let scale = 1;
  let bestBlob: Blob | null = null;
  let bestQuality = 85;
  let finalW = img.naturalWidth;
  let finalH = img.naturalHeight;

  for (let pass = 0; pass < 4; pass++) {
    const w = Math.max(64, Math.round(img.naturalWidth * scale));
    const h = Math.max(64, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    if (format === 'jpg' || format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    // Binary search quality between 12 and 95
    let low = 12;
    let high = 95;
    let passBest: Blob | null = null;
    let passBestQ = low;

    for (let step = 0; step < 7; step++) {
      const mid = Math.round((low + high) / 2);
      const blob = await canvasToBlob(canvas, format, mid);
      if (blob.size <= targetBytes) {
        passBest = blob;
        passBestQ = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (passBest) {
      bestBlob = passBest;
      bestQuality = passBestQ;
      finalW = w;
      finalH = h;
      canvas.width = 0;
      canvas.height = 0;
      break;
    }

    // Even lowest quality exceeded target; save it and shrink dimensions slightly
    const fallback = await canvasToBlob(canvas, format, 12);
    bestBlob = fallback;
    bestQuality = 12;
    finalW = w;
    finalH = h;
    canvas.width = 0;
    canvas.height = 0;

    const ratio = Math.sqrt(targetBytes / Math.max(1, fallback.size));
    scale = Math.max(0.2, scale * Math.min(0.85, Math.max(0.5, ratio * 0.96)));
  }

  return {
    blob: bestBlob!,
    qualityUsed: bestQuality,
    width: finalW,
    height: finalH,
  };
}

// CRC32 table for writing real PNG pHYs DPI metadata chunk
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Injects physical DPI metadata into exported JPEG (JFIF APP0) or PNG (pHYs) blobs
 * so Windows 10 Explorer, Word, and Photoshop honor the user's chosen print DPI.
 */
export async function embedDpiMetadata(blob: Blob, dpi: number): Promise<Blob> {
  const safeDpi = Math.max(1, Math.min(2400, Math.round(dpi)));
  const buf = new Uint8Array(await blob.arrayBuffer());

  if (blob.type === 'image/jpeg' && buf.length > 20 && buf[0] === 0xff && buf[1] === 0xd8) {
    // Update existing JFIF APP0 header if present
    if (
      buf[2] === 0xff &&
      buf[3] === 0xe0 &&
      buf[6] === 0x4a && // J
      buf[7] === 0x46 && // F
      buf[8] === 0x49 && // I
      buf[9] === 0x46 // F
    ) {
      const copy = buf.slice();
      copy[13] = 1; // units = pixels per inch
      copy[14] = (safeDpi >> 8) & 0xff;
      copy[15] = safeDpi & 0xff;
      copy[16] = (safeDpi >> 8) & 0xff;
      copy[17] = safeDpi & 0xff;
      return new Blob([copy], { type: 'image/jpeg' });
    }
    return blob;
  }

  if (blob.type === 'image/png' && buf.length > 33) {
    const ppm = Math.round(safeDpi / 0.0254); // pixels per meter
    // Build pHYs chunk (length 9, type 'pHYs', 4B xPpm, 4B yPpm, 1B unit=1, 4B crc)
    const physChunk = new Uint8Array(21);
    const view = new DataView(physChunk.buffer);
    view.setUint32(0, 9, false);
    physChunk.set([0x70, 0x48, 0x59, 0x73], 4); // 'pHYs'
    view.setUint32(8, ppm, false);
    view.setUint32(12, ppm, false);
    physChunk[16] = 1; // meter
    const crcVal = crc32(physChunk.subarray(4, 17));
    view.setUint32(17, crcVal, false);

    // Insert right after IHDR chunk (8B signature + 25B IHDR = offset 33)
    const out = new Uint8Array(buf.length + physChunk.length);
    out.set(buf.subarray(0, 33), 0);
    out.set(physChunk, 33);
    out.set(buf.subarray(33), 33 + physChunk.length);
    return new Blob([out], { type: 'image/png' });
  }

  return blob;
}
