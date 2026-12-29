import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, degrees } from 'pdf-lib';
import { jsPDF } from 'jspdf';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export type PdfDocHandle = pdfjsLib.PDFDocumentProxy;

const loadingTasks = new WeakMap<PdfDocHandle, pdfjsLib.PDFDocumentLoadingTask>();

export async function loadPdfDocument(data: ArrayBuffer | Uint8Array): Promise<PdfDocHandle> {
  // Always pass a copy so PDF.js worker transfer cannot detach the caller's buffer
  const copy = data instanceof Uint8Array ? data.slice() : new Uint8Array(data).slice();
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const doc = await loadingTask.promise;
  loadingTasks.set(doc, loadingTask);
  return doc;
}

export async function destroyPdfDocument(doc: PdfDocHandle | null): Promise<void> {
  if (!doc) return;
  try {
    await doc.cleanup();
  } catch {
    // Ignore cleanup errors if already torn down
  }
  const task = loadingTasks.get(doc);
  if (task) {
    loadingTasks.delete(doc);
    try {
      await task.destroy();
    } catch {
      // Ignore destroy errors if already torn down
    }
  }
}

export async function renderPdfPageToCanvas(
  doc: PdfDocHandle,
  pageNumber: number,
  options: {
    scale?: number;
    maxWidth?: number;
    rotationOffset?: number;
    background?: string;
  } = {}
): Promise<{ canvas: HTMLCanvasElement; widthPt: number; heightPt: number; rotation: number }> {
  const page = await doc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const totalRotation = (page.rotate + (options.rotationOffset ?? 0) + 3600) % 360;

  let scale = options.scale ?? 1.5;
  if (options.maxWidth && baseViewport.width > 0) {
    const rotated = totalRotation === 90 || totalRotation === 270;
    const refWidth = rotated ? baseViewport.height : baseViewport.width;
    scale = options.maxWidth / refWidth;
  }

  const viewport = page.getViewport({ scale, rotation: totalRotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not initialize canvas context for PDF rendering.');

  ctx.fillStyle = options.background ?? '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  page.cleanup();

  return {
    canvas,
    widthPt: baseViewport.width,
    heightPt: baseViewport.height,
    rotation: page.rotate,
  };
}

export async function renderPdfPageToBlob(
  doc: PdfDocHandle,
  pageNumber: number,
  format: 'jpg' | 'jpeg' | 'png',
  dpi: number,
  quality: number
): Promise<{ blob: Blob; width: number; height: number }> {
  // PDF coordinates are 72 points per inch
  const scale = Math.max(0.5, Math.min(4.5, dpi / 72));
  const { canvas } = await renderPdfPageToCanvas(doc, pageNumber, { scale, background: '#ffffff' });
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const q = format === 'png' ? undefined : Math.max(0.1, Math.min(1, quality / 100));

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error(`Failed to encode page ${pageNumber}.`))),
      mime,
      q
    );
  });

  const width = canvas.width;
  const height = canvas.height;
  // Release backing store immediately for large PDFs
  canvas.width = 0;
  canvas.height = 0;

  return { blob, width, height };
}

export async function mergePdfBuffers(buffers: ArrayBuffer[]): Promise<Blob> {
  if (buffers.length === 0) throw new Error('No PDF files provided.');
  const merged = await PDFDocument.create();

  for (let i = 0; i < buffers.length; i++) {
    const src = await PDFDocument.load(buffers[i], { ignoreEncryption: false });
    const copiedPages = await merged.copyPages(src, src.getPageIndices());
    for (const page of copiedPages) {
      merged.addPage(page);
    }
  }

  const bytes = await merged.save();
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
}

export async function exportModifiedPdf(
  sourceBuffer: ArrayBuffer,
  pageNumbers: number[],
  extraRotations: Record<number, number> = {}
): Promise<Blob> {
  const src = await PDFDocument.load(sourceBuffer, { ignoreEncryption: false });
  const out = await PDFDocument.create();
  const total = src.getPageCount();
  const validIndices = pageNumbers
    .filter((n) => n >= 1 && n <= total)
    .map((n) => n - 1);

  if (validIndices.length === 0) {
    throw new Error('No valid pages selected.');
  }

  const copied = await out.copyPages(src, validIndices);
  copied.forEach((page, idx) => {
    const origPageNum = validIndices[idx] + 1;
    const addRot = extraRotations[origPageNum] ?? 0;
    if (addRot !== 0) {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + addRot + 3600) % 360));
    }
    out.addPage(page);
  });

  const bytes = await out.save();
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
}

export type PageSizeKey = 'a4' | 'a3' | 'a5' | 'letter' | 'legal' | 'custom';

export const PDF_PAGE_SIZES_MM: Record<Exclude<PageSizeKey, 'custom'>, { label: string; w: number; h: number }> = {
  a4: { label: 'A4 (210 × 297 mm)', w: 210, h: 297 },
  a3: { label: 'A3 (297 × 420 mm)', w: 297, h: 420 },
  a5: { label: 'A5 (148 × 210 mm)', w: 148, h: 210 },
  letter: { label: 'Letter (215.9 × 279.4 mm)', w: 215.9, h: 279.4 },
  legal: { label: 'Legal (215.9 × 355.6 mm)', w: 215.9, h: 355.6 },
};

export interface ImageToPdfOptions {
  pageSize: PageSizeKey;
  customWidthMm: number;
  customHeightMm: number;
  orientation: 'portrait' | 'landscape';
  fitMode: 'contain' | 'cover' | 'stretch';
  marginMm: number;
  quality: number; // 10 - 100
  onProgress?: (current: number, total: number) => void;
}

export async function createPdfFromImages(
  images: Array<{ file: File; previewUrl: string; width: number; height: number }>,
  opts: ImageToPdfOptions
): Promise<Blob> {
  if (images.length === 0) throw new Error('Please upload at least one image.');

  const base =
    opts.pageSize === 'custom'
      ? { w: Math.max(20, opts.customWidthMm), h: Math.max(20, opts.customHeightMm) }
      : PDF_PAGE_SIZES_MM[opts.pageSize];

  const pageW = opts.orientation === 'landscape' ? Math.max(base.w, base.h) : Math.min(base.w, base.h);
  const pageH = opts.orientation === 'landscape' ? Math.min(base.w, base.h) : Math.max(base.w, base.h);

  const pdf = new jsPDF({
    orientation: opts.orientation,
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  });

  const maxMargin = Math.min(pageW, pageH) * 0.4;
  const margin = Math.max(0, Math.min(opts.marginMm, maxMargin));
  const boxW = Math.max(10, pageW - margin * 2);
  const boxH = Math.max(10, pageH - margin * 2);

  for (let i = 0; i < images.length; i++) {
    if (i > 0) pdf.addPage([pageW, pageH], opts.orientation);

    const item = images[i];
    const img = await loadHtmlImage(item.previewUrl);
    const qualityFactor = Math.max(0.15, Math.min(1, opts.quality / 100));

    // Render onto an offscreen canvas so WEBP/PNG/transparent images embed reliably at chosen quality
    const canvas = document.createElement('canvas');
    const maxPx = 2600;
    const scaleDown = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
    const srcW = Math.max(1, Math.round(img.naturalWidth * scaleDown));
    const srcH = Math.max(1, Math.round(img.naturalHeight * scaleDown));

    let drawX = margin;
    let drawY = margin;
    let drawW = boxW;
    let drawH = boxH;

    if (opts.fitMode === 'cover') {
      // Crop source to fill box aspect ratio cleanly
      const boxRatio = boxW / boxH;
      const imgRatio = srcW / srcH;
      let sx = 0;
      let sy = 0;
      let sw = srcW;
      let sh = srcH;
      if (imgRatio > boxRatio) {
        sw = srcH * boxRatio;
        sx = (srcW - sw) / 2;
      } else {
        sh = srcW / boxRatio;
        sy = (srcH - sh) / 2;
      }
      canvas.width = Math.max(1, Math.round(sw));
      canvas.height = Math.max(1, Math.round(sh));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(
        img,
        sx / scaleDown,
        sy / scaleDown,
        sw / scaleDown,
        sh / scaleDown,
        0,
        0,
        canvas.width,
        canvas.height
      );
    } else {
      canvas.width = srcW;
      canvas.height = srcH;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, srcW, srcH);
      ctx.drawImage(img, 0, 0, srcW, srcH);

      if (opts.fitMode === 'contain') {
        const imgRatio = srcW / srcH;
        const boxRatio = boxW / boxH;
        if (imgRatio > boxRatio) {
          drawW = boxW;
          drawH = boxW / imgRatio;
          drawY = margin + (boxH - drawH) / 2;
        } else {
          drawH = boxH;
          drawW = boxH * imgRatio;
          drawX = margin + (boxW - drawW) / 2;
        }
      }
    }

    const dataUrl = canvas.toDataURL('image/jpeg', qualityFactor);
    pdf.addImage(dataUrl, 'JPEG', drawX, drawY, drawW, drawH, undefined, opts.quality >= 92 ? 'NONE' : 'FAST');

    canvas.width = 0;
    canvas.height = 0;
    opts.onProgress?.(i + 1, images.length);
  }

  return pdf.output('blob');
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image for PDF export.'));
    img.src = src;
  });
}
