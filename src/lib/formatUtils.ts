export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB safety cap

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : dm))} ${sizes[i]}`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export function sanitizeBaseName(name: string): string {
  return name.replace(/[^a-zA-Z0-9-_ ]+/g, '_').trim() || 'ns-editor-file';
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Parses a human page range like "1-3, 5, 7-9" into unique 1-based page numbers
 * sorted in user-entered order (or clamped to totalPages).
 */
export function parsePageRange(input: string, totalPages: number): number[] {
  const cleaned = input.trim();
  if (!cleaned) return Array.from({ length: totalPages }, (_, i) => i + 1);

  const result: number[] = [];
  const seen = new Set<number>();
  const parts = cleaned.split(/[,;\s]+/).filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [rawStart, rawEnd] = part.split('-');
      const start = Number.parseInt(rawStart, 10);
      const end = Number.parseInt(rawEnd, 10);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (p >= 1 && p <= totalPages && !seen.has(p)) {
          seen.add(p);
          result.push(p);
        }
      }
    } else {
      const p = Number.parseInt(part, 10);
      if (Number.isFinite(p) && p >= 1 && p <= totalPages && !seen.has(p)) {
        seen.add(p);
        result.push(p);
      }
    }
  }
  return result;
}

export type PhysicalUnit = 'px' | 'percent' | 'cm' | 'in' | 'mm';

export function unitToPixels(value: number, unit: PhysicalUnit, dpi: number, basePx: number): number {
  const safeDpi = Math.max(1, dpi);
  switch (unit) {
    case 'px':
      return Math.max(1, Math.round(value));
    case 'percent':
      return Math.max(1, Math.round((value / 100) * basePx));
    case 'in':
      return Math.max(1, Math.round(value * safeDpi));
    case 'cm':
      return Math.max(1, Math.round((value / 2.54) * safeDpi));
    case 'mm':
      return Math.max(1, Math.round((value / 25.4) * safeDpi));
  }
}

export function pixelsToUnit(px: number, unit: PhysicalUnit, dpi: number, basePx: number): number {
  const safeDpi = Math.max(1, dpi);
  switch (unit) {
    case 'px':
      return Math.round(px);
    case 'percent':
      return basePx > 0 ? Number(((px / basePx) * 100).toFixed(1)) : 100;
    case 'in':
      return Number((px / safeDpi).toFixed(3));
    case 'cm':
      return Number(((px / safeDpi) * 2.54).toFixed(2));
    case 'mm':
      return Number(((px / safeDpi) * 25.4).toFixed(1));
  }
}
