import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import { Download, FolderArchive, Loader2, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import { canvasToBlob, loadImageElement, loadImageFile } from '../../lib/imageEngine';
import { downloadBlob, formatBytes, sanitizeBaseName, stripExtension } from '../../lib/formatUtils';
import type { RecentFileEntry, SupportedImageFormat, ToastType } from '../../types';

interface BatchItem {
  id: string;
  file: File;
  url: string;
  width: number;
  height: number;
}

const QUICK_PRESETS = [
  { label: 'HD 1280×720', w: 1280, h: 720 },
  { label: 'Full HD 1920×1080', w: 1920, h: 1080 },
  { label: '4K 3840×2160', w: 3840, h: 2160 },
  { label: 'Square 1080×1080', w: 1080, h: 1080 },
  { label: 'Story 1080×1920', w: 1080, h: 1920 },
  { label: 'Thumb 640×360', w: 640, h: 360 },
];

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function ResizeEditorTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['resize-editor'];
  const [items, setItems] = useState<BatchItem[]>([]);
  const [mode, setMode] = useState<'pixels' | 'percent'>('pixels');
  const [targetW, setTargetW] = useState(1280);
  const [targetH, setTargetH] = useState(720);
  const [percent, setPercent] = useState(50);
  const [lockRatio, setLockRatio] = useState(true);
  const [outputFormat, setOutputFormat] = useState<SupportedImageFormat>('jpg');
  const [quality, setQuality] = useState(90);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    return () => {
      items.forEach((it) => URL.revokeObjectURL(it.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddFiles = async (files: File[]) => {
    const added: BatchItem[] = [];
    for (const file of files) {
      try {
        const meta = await loadImageFile(file);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: meta.file,
          url: meta.url,
          width: meta.width,
          height: meta.height,
        });
      } catch (err) {
        onNotify('error', 'Load failed', err instanceof Error ? err.message : undefined);
      }
    }
    if (added.length > 0) {
      if (items.length === 0) {
        setTargetW(added[0].width);
        setTargetH(added[0].height);
      }
      setItems((prev) => [...prev, ...added]);
    }
  };

  const refItem = items[0];
  const calcDims = (item: BatchItem) => {
    if (mode === 'percent') {
      const f = Math.max(0.05, percent / 100);
      return {
        w: Math.max(1, Math.round(item.width * f)),
        h: Math.max(1, Math.round(item.height * f)),
      };
    }
    if (lockRatio && item.height > 0 && item.width > 0) {
      const scale = targetW / item.width;
      return {
        w: Math.max(1, targetW),
        h: Math.max(1, Math.round(item.height * scale)),
      };
    }
    return { w: Math.max(1, targetW), h: Math.max(1, targetH) };
  };

  const handleWidthChange = (nextW: number) => {
    const safe = Math.max(1, Math.min(10000, Math.round(nextW || 1)));
    setTargetW(safe);
    if (lockRatio && refItem && refItem.width > 0) {
      setTargetH(Math.max(1, Math.round((safe * refItem.height) / refItem.width)));
    }
  };

  const handleHeightChange = (nextH: number) => {
    const safe = Math.max(1, Math.min(10000, Math.round(nextH || 1)));
    setTargetH(safe);
    if (lockRatio && refItem && refItem.height > 0) {
      setTargetW(Math.max(1, Math.round((safe * refItem.width) / refItem.height)));
    }
  };

  const renderItem = async (item: BatchItem): Promise<{ blob: Blob; w: number; h: number }> => {
    const { w, h } = calcDims(item);
    const img = await loadImageElement(item.url);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    if (outputFormat === 'jpg' || outputFormat === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await canvasToBlob(canvas, outputFormat, quality);
    canvas.width = 0;
    canvas.height = 0;
    return { blob, w, h };
  };

  const handleExport = async () => {
    if (items.length === 0) return;
    setWorking(true);
    try {
      if (items.length === 1) {
        const it = items[0];
        const { blob, w, h } = await renderItem(it);
        const outName = `${stripExtension(it.file.name)}-${w}x${h}.${outputFormat}`;
        downloadBlob(blob, outName);
        onRecordRecent({
          fileName: outName,
          toolId: 'resize-editor',
          toolName: tool.name,
          actionSummary: `${it.width}×${it.height} → ${w}×${h} px`,
          originalSize: it.file.size,
          outputSize: blob.size,
        });
        onNotify('success', 'Resized image downloaded', `${outName} (${formatBytes(blob.size)})`);
      } else {
        const zip = new JSZip();
        for (const it of items) {
          const { blob, w, h } = await renderItem(it);
          zip.file(`${sanitizeBaseName(stripExtension(it.file.name))}-${w}x${h}.${outputFormat}`, blob);
        }
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(zipBlob, 'ns-editor-resized-images.zip');
        onRecordRecent({
          fileName: 'ns-editor-resized-images.zip',
          toolId: 'resize-editor',
          toolName: tool.name,
          actionSummary: `Batch resized ${items.length} images`,
          outputSize: zipBlob.size,
        });
        onNotify('success', 'ZIP downloaded', `${items.length} resized images`);
      }
    } catch (err) {
      onNotify('error', 'Resize failed', err instanceof Error ? err.message : undefined);
    } finally {
      setWorking(false);
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((i) => i.id !== id);
    });
  };

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                items.forEach((i) => URL.revokeObjectURL(i.url));
                setItems([]);
              }}
              className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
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
          label="Drop one or more images to resize"
          hint="Scale quickly by exact pixels, percentage, or standard HD / 4K / square presets. Multiple images download as a ZIP."
          onFiles={handleAddFiles}
          onError={(msg) => onNotify('error', 'Upload rejected', msg)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between px-1">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {items.length} image{items.length > 1 ? 's' : ''} queued
              </p>
              <label className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Add More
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
              const out = calcDims(item);
              return (
                <div key={item.id} className="surface-3d rounded-2xl p-4 flex items-center gap-4">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0">
                    <img src={item.url} alt={item.file.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {item.file.name}
                    </p>
                    <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                      {item.width}×{item.height} px {'→'}{' '}
                      <span className="text-blue-600 dark:text-blue-400 font-semibold">
                        {out.w}×{out.h} px
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    aria-label="Remove image"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-4">
            <div className="surface-3d rounded-2xl p-5 space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setMode('pixels')}
                  className={`py-2 text-xs font-semibold rounded-lg ${
                    mode === 'pixels'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  By Pixels
                </button>
                <button
                  type="button"
                  onClick={() => setMode('percent')}
                  className={`py-2 text-xs font-semibold rounded-lg ${
                    mode === 'percent'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  By Percent
                </button>
              </div>

              {mode === 'pixels' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Target Size (px)
                    </span>
                    <button
                      type="button"
                      onClick={() => setLockRatio((l) => !l)}
                      className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md ${
                        lockRatio
                          ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                          : 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      {lockRatio ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      Ratio
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Width</label>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={targetW}
                        onChange={(e) => handleWidthChange(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Height</label>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={targetH}
                        onChange={(e) => handleHeightChange(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <span className="block text-[11px] font-semibold text-slate-500 mb-1.5">
                      Quick Presets
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            setLockRatio(false);
                            setTargetW(p.w);
                            setTargetH(p.h);
                          }}
                          className="btn-secondary-3d px-2.5 py-1 rounded-lg text-[11px] font-medium"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Scale Percentage</span>
                    <span className="font-mono tabular-nums font-semibold text-blue-600">{percent}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={300}
                    value={percent}
                    onChange={(e) => setPercent(Number(e.target.value))}
                    className="ns-slider w-full"
                  />
                  <div className="mt-2.5 flex gap-1.5">
                    {[25, 50, 75, 150, 200].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setPercent(v)}
                        className="btn-secondary-3d flex-1 py-1 rounded-lg text-[11px] font-mono"
                      >
                        {v}%
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                {(['jpg', 'png', 'webp'] as const).map((f) => (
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

              {outputFormat !== 'png' && (
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-slate-600 dark:text-slate-300">Quality</span>
                    <span className="font-mono tabular-nums text-slate-500">{quality}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="ns-slider w-full"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={working}
                onClick={handleExport}
                className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
              >
                {working ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : items.length > 1 ? (
                  <FolderArchive className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {items.length > 1 ? `Resize & Download ZIP (${items.length})` : 'Resize & Download'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
