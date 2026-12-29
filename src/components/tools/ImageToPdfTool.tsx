import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  GripVertical,
  Loader2,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import { loadImageFile } from '../../lib/imageEngine';
import {
  createPdfFromImages,
  PDF_PAGE_SIZES_MM,
  type PageSizeKey,
} from '../../lib/pdfEngine';
import { downloadBlob, formatBytes } from '../../lib/formatUtils';
import { printPdfBlob } from '../../lib/printHelper';
import type { RecentFileEntry, ToastType } from '../../types';

interface UploadedImage {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function ImageToPdfTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['image-to-pdf'];
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeKey>('a4');
  const [customWidthMm, setCustomWidthMm] = useState(210);
  const [customHeightMm, setCustomHeightMm] = useState(297);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [fitMode, setFitMode] = useState<'contain' | 'cover' | 'stretch'>('contain');
  const [marginMm, setMarginMm] = useState(10);
  const [quality, setQuality] = useState(88);
  const [outputName, setOutputName] = useState('ns-editor-images');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);

  // Cleanup all object URLs on unmount
  useEffect(() => {
    return () => {
      images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pageDims = useMemo(() => {
    const base =
      pageSize === 'custom'
        ? { w: Math.max(20, customWidthMm || 210), h: Math.max(20, customHeightMm || 297) }
        : PDF_PAGE_SIZES_MM[pageSize];
    return {
      w: orientation === 'landscape' ? Math.max(base.w, base.h) : Math.min(base.w, base.h),
      h: orientation === 'landscape' ? Math.min(base.w, base.h) : Math.max(base.w, base.h),
    };
  }, [pageSize, customWidthMm, customHeightMm, orientation]);

  const handleAddFiles = async (files: File[]) => {
    const loaded: UploadedImage[] = [];
    for (const file of files) {
      try {
        const meta = await loadImageFile(file);
        loaded.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: meta.file,
          previewUrl: meta.url,
          width: meta.width,
          height: meta.height,
        });
      } catch (err) {
        onNotify('error', 'Failed to load image', err instanceof Error ? err.message : undefined);
      }
    }
    if (loaded.length > 0) {
      setImages((prev) => [...prev, ...loaded]);
      onNotify('success', `Added ${loaded.length} image${loaded.length > 1 ? 's' : ''}`);
    }
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((i) => i.id !== id);
      if (activePreviewIdx >= next.length) setActivePreviewIdx(Math.max(0, next.length - 1));
      return next;
    });
  };

  const moveImage = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const clearAll = () => {
    images.forEach((i) => URL.revokeObjectURL(i.previewUrl));
    setImages([]);
    setActivePreviewIdx(0);
    setPreviewOpen(false);
  };

  const buildPdf = async (): Promise<Blob | null> => {
    if (images.length === 0) return null;
    setProcessing(true);
    setProgress({ current: 0, total: images.length });
    try {
      const blob = await createPdfFromImages(images, {
        pageSize,
        customWidthMm,
        customHeightMm,
        orientation,
        fitMode,
        marginMm,
        quality,
        onProgress: (current, total) => setProgress({ current, total }),
      });
      return blob;
    } catch (err) {
      onNotify('error', 'PDF creation failed', err instanceof Error ? err.message : 'Unexpected error.');
      return null;
    } finally {
      setProcessing(false);
      setProgress(null);
    }
  };

  const handleDownload = async () => {
    const blob = await buildPdf();
    if (!blob) return;
    const filename = `${(outputName || 'ns-editor-images').replace(/\.pdf$/i, '')}.pdf`;
    downloadBlob(blob, filename);
    const totalInput = images.reduce((acc, img) => acc + img.file.size, 0);
    onRecordRecent({
      fileName: filename,
      toolId: 'image-to-pdf',
      toolName: tool.name,
      actionSummary: `${images.length} page${images.length > 1 ? 's' : ''} · ${pageSize.toUpperCase()} ${orientation}`,
      originalSize: totalInput,
      outputSize: blob.size,
    });
    onNotify('success', 'PDF downloaded', `${filename} (${formatBytes(blob.size)})`);
  };

  const handlePrint = async () => {
    const blob = await buildPdf();
    if (!blob) return;
    try {
      await printPdfBlob(blob);
      onNotify('info', 'Print dialog opened');
    } catch (err) {
      onNotify('error', 'Print failed', err instanceof Error ? err.message : undefined);
    }
  };

  const previewItem = images[activePreviewIdx];
  const marginPctX = Math.min(40, (marginMm / pageDims.w) * 100);
  const marginPctY = Math.min(40, (marginMm / pageDims.h) * 100);

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          images.length > 0 && (
            <>
              <button type="button" onClick={clearAll} className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap">
                Clear All
              </button>
              <button
                type="button"
                onClick={() => setPreviewOpen((v) => !v)}
                className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                {previewOpen ? 'Hide Preview' : 'Preview PDF'}
              </button>
            </>
          )
        }
      />

      {images.length === 0 ? (
        <DropZone
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          allowedExtensions={['jpg', 'jpeg', 'png', 'webp']}
          multiple
          label="Drop images to build your PDF"
          hint="Supports JPG, JPEG, PNG, and WEBP. Upload multiple images and arrange them in any order."
          onFiles={handleAddFiles}
          onError={(msg) => onNotify('error', 'Upload rejected', msg)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Images List / Preview */}
          <div className="lg:col-span-8 space-y-5 min-w-0">
            {previewOpen && previewItem && (
              <div className="surface-3d rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Page Layout Preview
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Page {activePreviewIdx + 1} of {images.length} · {pageDims.w} × {pageDims.h} mm · {orientation}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={activePreviewIdx === 0}
                      onClick={() => setActivePreviewIdx((i) => Math.max(0, i - 1))}
                      className="btn-secondary-3d rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={activePreviewIdx >= images.length - 1}
                      onClick={() => setActivePreviewIdx((i) => Math.min(images.length - 1, i + 1))}
                      className="btn-secondary-3d rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      Next
                    </button>
                  </div>
                </div>

                <div className="flex justify-center bg-slate-100 dark:bg-slate-950/70 rounded-xl p-6 overflow-hidden">
                  <div
                    className="relative bg-white shadow-xl shadow-slate-900/15 dark:shadow-black/50 border border-slate-200 transition-all"
                    style={{
                      aspectRatio: `${pageDims.w} / ${pageDims.h}`,
                      width: orientation === 'landscape' ? '100%' : 'auto',
                      maxWidth: orientation === 'landscape' ? '560px' : '360px',
                      maxHeight: '460px',
                      height: orientation === 'portrait' ? '440px' : 'auto',
                    }}
                  >
                    <div
                      className="absolute border border-dashed border-blue-200 overflow-hidden"
                      style={{
                        top: `${marginPctY}%`,
                        bottom: `${marginPctY}%`,
                        left: `${marginPctX}%`,
                        right: `${marginPctX}%`,
                      }}
                    >
                      <img
                        src={previewItem.previewUrl}
                        alt={previewItem.file.name}
                        className={`w-full h-full ${
                          fitMode === 'cover'
                            ? 'object-cover'
                            : fitMode === 'stretch'
                            ? 'object-fill'
                            : 'object-contain'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="surface-3d rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Pages ({images.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Drag cards or use arrows to reorder pages before exporting.
                  </p>
                </div>
                <label className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap">
                  <Plus className="w-3.5 h-3.5" />
                  Add Images
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) handleAddFiles(Array.from(e.target.files));
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {images.map((item, idx) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) moveImage(dragIdx, idx);
                      setDragIdx(null);
                    }}
                    onClick={() => setActivePreviewIdx(idx)}
                    className={`group rounded-xl border p-2.5 cursor-pointer transition-all ${
                      previewOpen && activePreviewIdx === idx
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-blue-400'
                    }`}
                  >
                    <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 mb-2.5">
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="w-full h-full object-contain"
                      />
                      <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[11px] font-mono tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="absolute top-1.5 right-1.5 p-1 rounded-md bg-white/85 dark:bg-slate-900/85 text-slate-600 dark:text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity">
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {item.file.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {item.width}×{item.height} · {formatBytes(item.file.size)}
                    </p>

                    <div className="flex items-center justify-between gap-1 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveImage(idx, idx - 1);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                          aria-label="Move page up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveImage(idx, idx + 1);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                          aria-label="Move page down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeImage(item.id);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        aria-label="Remove image"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Settings */}
          <div className="lg:col-span-4 space-y-4">
            <div className="surface-3d rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                PDF Layout Settings
              </h2>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Page Size
                </label>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value as PageSizeKey)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="a4">A4 (210 × 297 mm)</option>
                  <option value="a3">A3 (297 × 420 mm)</option>
                  <option value="a5">A5 (148 × 210 mm)</option>
                  <option value="letter">Letter (215.9 × 279.4 mm)</option>
                  <option value="legal">Legal (215.9 × 355.6 mm)</option>
                  <option value="custom">Custom Size (mm)</option>
                </select>
              </div>

              {pageSize === 'custom' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Width (mm)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={1500}
                      value={customWidthMm}
                      onChange={(e) => setCustomWidthMm(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Height (mm)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={1500}
                      value={customHeightMm}
                      onChange={(e) => setCustomHeightMm(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div>
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Orientation
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                  {(['portrait', 'landscape'] as const).map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => setOrientation(o)}
                      className={`py-2 text-xs font-semibold rounded-lg capitalize transition-all ${
                        orientation === o
                          ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Image Placement
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                  {(
                    [
                      ['contain', 'Fit'],
                      ['cover', 'Fill'],
                      ['stretch', 'Stretch'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFitMode(val)}
                      className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                        fitMode === val
                          ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Page Margin
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {marginMm} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={marginMm}
                  onChange={(e) => setMarginMm(Number(e.target.value))}
                  className="ns-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Image Quality
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {quality}%
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="ns-slider w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Output File Name
                </label>
                <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                  <input
                    type="text"
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 text-sm bg-transparent focus:outline-none"
                  />
                  <span className="px-3 text-xs font-mono text-slate-400 bg-slate-50 dark:bg-slate-800/60 py-2 border-l border-slate-200 dark:border-slate-700">
                    .pdf
                  </span>
                </div>
              </div>

              {processing && progress && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                    <span>Building PDF...</span>
                    <span>
                      {progress.current}/{progress.total}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-150"
                      style={{ width: `${(progress.current / Math.max(1, progress.total)) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 space-y-2.5">
                <button
                  type="button"
                  disabled={processing}
                  onClick={handleDownload}
                  className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
                >
                  {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  {processing ? 'Generating PDF...' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onClick={handlePrint}
                  className="btn-secondary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
                >
                  <Printer className="w-4 h-4" />
                  Print PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
