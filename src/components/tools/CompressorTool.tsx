import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import { Download, FolderArchive, Loader2, Plus, Trash2 } from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import {
  canvasToBlob,
  compressToTargetSize,
  loadImageElement,
  loadImageFile,
} from '../../lib/imageEngine';
import { downloadBlob, formatBytes, sanitizeBaseName, stripExtension } from '../../lib/formatUtils';
import type { RecentFileEntry, SupportedImageFormat, ToastType } from '../../types';

interface CompressItem {
  id: string;
  file: File;
  sourceUrl: string;
  origW: number;
  origH: number;
  compressedBlob: Blob | null;
  compressedUrl: string | null;
  outW: number;
  outH: number;
  qualityUsed: number;
  busy: boolean;
}

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function CompressorTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['compressor'];
  const [items, setItems] = useState<CompressItem[]>([]);
  const [mode, setMode] = useState<'quality' | 'target'>('quality');
  const [quality, setQuality] = useState(72);
  const [targetValue, setTargetValue] = useState(200);
  const [targetUnit, setTargetUnit] = useState<'KB' | 'MB'>('KB');
  const [outputFormat, setOutputFormat] = useState<SupportedImageFormat>('jpg');
  const [compressing, setCompressing] = useState(false);

  useEffect(() => {
    return () => {
      items.forEach((it) => {
        URL.revokeObjectURL(it.sourceUrl);
        if (it.compressedUrl) URL.revokeObjectURL(it.compressedUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddFiles = async (files: File[]) => {
    const added: CompressItem[] = [];
    for (const file of files) {
      try {
        const meta = await loadImageFile(file);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: meta.file,
          sourceUrl: meta.url,
          origW: meta.width,
          origH: meta.height,
          compressedBlob: null,
          compressedUrl: null,
          outW: meta.width,
          outH: meta.height,
          qualityUsed: quality,
          busy: false,
        });
      } catch (err) {
        onNotify('error', 'Load failed', err instanceof Error ? err.message : undefined);
      }
    }
    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
  };

  const runCompression = async () => {
    if (items.length === 0) return;
    setCompressing(true);
    const targetBytes =
      targetUnit === 'MB' ? Math.max(10, targetValue) * 1024 * 1024 : Math.max(10, targetValue) * 1024;

    const updated: CompressItem[] = [];
    for (const item of items) {
      try {
        const img = await loadImageElement(item.sourceUrl);
        let blob: Blob;
        let outW = img.naturalWidth;
        let outH = img.naturalHeight;
        let qUsed = quality;

        if (mode === 'target') {
          const res = await compressToTargetSize(img, targetBytes, outputFormat);
          blob = res.blob;
          outW = res.width;
          outH = res.height;
          qUsed = res.qualityUsed;
        } else {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d')!;
          if (outputFormat === 'jpg' || outputFormat === 'jpeg') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          ctx.drawImage(img, 0, 0);
          blob = await canvasToBlob(canvas, outputFormat, quality);
          canvas.width = 0;
          canvas.height = 0;
        }

        if (item.compressedUrl) URL.revokeObjectURL(item.compressedUrl);
        updated.push({
          ...item,
          compressedBlob: blob,
          compressedUrl: URL.createObjectURL(blob),
          outW,
          outH,
          qualityUsed: qUsed,
          busy: false,
        });
      } catch (err) {
        onNotify('error', `Failed to compress ${item.file.name}`, err instanceof Error ? err.message : undefined);
        updated.push(item);
      }
    }

    setItems(updated);
    setCompressing(false);
    onNotify('success', `Compressed ${updated.length} image${updated.length > 1 ? 's' : ''}`);
  };

  const downloadSingle = (item: CompressItem) => {
    if (!item.compressedBlob) return;
    const ext = mode === 'target' && outputFormat === 'png' ? 'jpeg' : outputFormat;
    const outName = `${stripExtension(item.file.name)}-compressed.${ext}`;
    downloadBlob(item.compressedBlob, outName);
    const savedPct = Math.max(0, Math.round((1 - item.compressedBlob.size / item.file.size) * 100));
    onRecordRecent({
      fileName: outName,
      toolId: 'compressor',
      toolName: tool.name,
      actionSummary: `${savedPct}% smaller`,
      originalSize: item.file.size,
      outputSize: item.compressedBlob.size,
    });
  };

  const downloadZip = async () => {
    const ready = items.filter((i) => i.compressedBlob);
    if (ready.length === 0) return;
    const zip = new JSZip();
    const ext = mode === 'target' && outputFormat === 'png' ? 'jpeg' : outputFormat;
    ready.forEach((it) => {
      const name = `${sanitizeBaseName(stripExtension(it.file.name))}-compressed.${ext}`;
      zip.file(name, it.compressedBlob!);
    });
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(zipBlob, 'ns-editor-compressed-images.zip');
    onNotify('success', 'ZIP downloaded', `${ready.length} compressed images`);
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const found = prev.find((i) => i.id === id);
      if (found) {
        URL.revokeObjectURL(found.sourceUrl);
        if (found.compressedUrl) URL.revokeObjectURL(found.compressedUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearAll = () => {
    items.forEach((it) => {
      URL.revokeObjectURL(it.sourceUrl);
      if (it.compressedUrl) URL.revokeObjectURL(it.compressedUrl);
    });
    setItems([]);
  };

  const totalOrig = items.reduce((s, i) => s + i.file.size, 0);
  const readyItems = items.filter((i) => i.compressedBlob);
  const totalComp = readyItems.reduce((s, i) => s + (i.compressedBlob?.size ?? 0), 0);
  const totalSavedPct =
    readyItems.length > 0 && totalOrig > 0
      ? Math.round((1 - totalComp / readyItems.reduce((s, i) => s + i.file.size, 0)) * 100)
      : 0;

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          items.length > 0 && (
            <button type="button" onClick={clearAll} className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold">
              Clear All
            </button>
          )
        }
      />

      {items.length === 0 ? (
        <DropZone
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          allowedExtensions={['jpg', 'jpeg', 'png', 'webp']}
          multiple
          label="Drop images to compress"
          hint="Upload one or multiple images. Shrink by quality slider or exact target KB/MB size with real compression savings."
          onFiles={handleAddFiles}
          onError={(msg) => onNotify('error', 'Upload rejected', msg)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {items.length} image{items.length > 1 ? 's' : ''} · Original {formatBytes(totalOrig)}
                {readyItems.length > 0 && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    {' '}
                    · Saved {totalSavedPct}%
                  </span>
                )}
              </p>
              <label className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer">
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

            {items.map((item) => {
              const savedPct = item.compressedBlob
                ? Math.round((1 - item.compressedBlob.size / item.file.size) * 100)
                : null;

              return (
                <div key={item.id} className="surface-3d rounded-2xl p-4 flex items-center gap-4">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700">
                    <img
                      src={item.compressedUrl ?? item.sourceUrl}
                      alt={item.file.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {item.file.name}
                    </p>
                    <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatBytes(item.file.size)}
                      {item.compressedBlob && (
                        <>
                          {' → '}
                          <span className="text-blue-600 dark:text-blue-400 font-semibold">
                            {formatBytes(item.compressedBlob.size)}
                          </span>
                          {' · '}
                          <span
                            className={
                              savedPct! >= 0
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-amber-600 dark:text-amber-400'
                            }
                          >
                            {savedPct! >= 0 ? `-${savedPct}%` : `+${Math.abs(savedPct!)}%`}
                          </span>
                        </>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                      {item.origW}×{item.origH}
                      {item.compressedBlob && (item.outW !== item.origW || item.outH !== item.origH)
                        ? ` → ${item.outW}×${item.outH}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.compressedBlob && (
                      <button
                        type="button"
                        onClick={() => downloadSingle(item)}
                        className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Save
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      aria-label="Remove image"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-4">
            <div className="surface-3d rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Compression Settings
              </h2>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setMode('quality')}
                  className={`py-2 text-xs font-semibold rounded-lg ${
                    mode === 'quality'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  By Quality
                </button>
                <button
                  type="button"
                  onClick={() => setMode('target')}
                  className={`py-2 text-xs font-semibold rounded-lg ${
                    mode === 'target'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Target Size
                </button>
              </div>

              {mode === 'quality' ? (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Quality Level
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-500">{quality}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={95}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="ns-slider w-full"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Maximum Target Size
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={10}
                      max={10000}
                      value={targetValue}
                      onChange={(e) => setTargetValue(Number(e.target.value))}
                      className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                    <select
                      value={targetUnit}
                      onChange={(e) => setTargetUnit(e.target.value as 'KB' | 'MB')}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
                    >
                      <option value="KB">KB</option>
                      <option value="MB">MB</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Output Format
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                  {(['jpg', 'webp', 'png'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setOutputFormat(f)}
                      className={`py-1.5 text-xs font-mono font-semibold uppercase rounded-lg ${
                        outputFormat === f
                          ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={compressing}
                onClick={runCompression}
                className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
              >
                {compressing && <Loader2 className="w-4 h-4 animate-spin" />}
                {compressing ? 'Compressing...' : `Compress ${items.length} Image${items.length > 1 ? 's' : ''}`}
              </button>

              {readyItems.length > 1 && (
                <button
                  type="button"
                  onClick={downloadZip}
                  className="btn-dark-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
                >
                  <FolderArchive className="w-4 h-4" />
                  Download All (ZIP)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
