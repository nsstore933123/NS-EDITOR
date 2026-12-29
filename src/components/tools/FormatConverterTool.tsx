import { useEffect, useState } from 'react';
import { ArrowRight, Download, Loader2 } from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import { canvasToBlob, loadImageElement, loadImageFile } from '../../lib/imageEngine';
import { downloadBlob, formatBytes, stripExtension } from '../../lib/formatUtils';
import type { RecentFileEntry, SupportedImageFormat, ToastType } from '../../types';

const FORMAT_OPTIONS: Array<{ value: SupportedImageFormat; label: string; desc: string }> = [
  { value: 'png', label: 'PNG', desc: 'Lossless with transparency' },
  { value: 'jpg', label: 'JPG', desc: 'Compact photo format' },
  { value: 'jpeg', label: 'JPEG', desc: 'Standard photo format' },
  { value: 'webp', label: 'WEBP', desc: 'Modern smallest web format' },
];

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function FormatConverterTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['format-converter'];
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [targetFormat, setTargetFormat] = useState<SupportedImageFormat>('png');
  const [quality, setQuality] = useState(90);
  const [bgFill, setBgFill] = useState('#ffffff');
  const [convertedBlob, setConvertedBlob] = useState<Blob | null>(null);
  const [convertedUrl, setConvertedUrl] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (convertedUrl) URL.revokeObjectURL(convertedUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFiles = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    try {
      const meta = await loadImageFile(picked);
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      setSourceFile(meta.file);
      setSourceUrl(meta.url);
      setDims({ w: meta.width, h: meta.height });

      const ext = picked.name.split('.').pop()?.toLowerCase();
      if (ext === 'png') setTargetFormat('jpg');
      else if (ext === 'webp') setTargetFormat('png');
      else setTargetFormat('png');
    } catch (err) {
      onNotify('error', 'Load failed', err instanceof Error ? err.message : undefined);
    }
  };

  useEffect(() => {
    if (!sourceUrl) return;
    let cancelled = false;

    const run = async () => {
      setConverting(true);
      try {
        const img = await loadImageElement(sourceUrl);
        if (cancelled) return;
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        if (targetFormat === 'jpg' || targetFormat === 'jpeg') {
          ctx.fillStyle = bgFill;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0);
        const blob = await canvasToBlob(canvas, targetFormat, quality);
        canvas.width = 0;
        canvas.height = 0;
        if (cancelled) return;

        setConvertedBlob(blob);
        setConvertedUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      } catch (err) {
        if (!cancelled) {
          onNotify('error', 'Conversion failed', err instanceof Error ? err.message : undefined);
        }
      } finally {
        if (!cancelled) setConverting(false);
      }
    };

    const timer = setTimeout(run, 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sourceUrl, targetFormat, quality, bgFill, onNotify]);

  const handleDownload = () => {
    if (!convertedBlob || !sourceFile) return;
    const outName = `${stripExtension(sourceFile.name)}.${targetFormat}`;
    downloadBlob(convertedBlob, outName);
    onRecordRecent({
      fileName: outName,
      toolId: 'format-converter',
      toolName: tool.name,
      actionSummary: `${sourceExt.toUpperCase()} → ${targetFormat.toUpperCase()}`,
      originalSize: sourceFile.size,
      outputSize: convertedBlob.size,
    });
    onNotify('success', 'Image converted & downloaded', `${outName} (${formatBytes(convertedBlob.size)})`);
  };

  const reset = () => {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (convertedUrl) URL.revokeObjectURL(convertedUrl);
    setSourceFile(null);
    setSourceUrl(null);
    setConvertedBlob(null);
    setConvertedUrl(null);
  };

  const sourceExt = sourceFile?.name.split('.').pop()?.toLowerCase() ?? 'img';
  const sizeDeltaPct =
    sourceFile && convertedBlob
      ? Math.round(((convertedBlob.size - sourceFile.size) / sourceFile.size) * 100)
      : 0;

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          sourceFile && (
            <button type="button" onClick={reset} className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold">
              Change Image
            </button>
          )
        }
      />

      {!sourceFile ? (
        <DropZone
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          allowedExtensions={['jpg', 'jpeg', 'png', 'webp']}
          label="Drop an image to convert format"
          hint="Supports JPG to PNG, PNG to JPG, JPG to WEBP, WEBP to PNG, PNG to WEBP, JPEG to PNG, and PNG to JPEG."
          onFiles={handleFiles}
          onError={(msg) => onNotify('error', 'Upload rejected', msg)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <div className="surface-3d rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <span className="font-mono uppercase">{sourceExt}</span>
                  <ArrowRight className="w-4 h-4 text-blue-600" />
                  <span className="font-mono uppercase text-blue-600 dark:text-blue-400">
                    {targetFormat}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {dims.w} × {dims.h} px
                </span>
              </div>

              <div className="checkerboard-bg rounded-xl p-4 flex items-center justify-center min-h-[340px] max-h-[520px] overflow-hidden border border-slate-200 dark:border-slate-800 relative">
                {converting && (
                  <div className="absolute top-3 right-3 bg-white/90 dark:bg-slate-900/90 px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-sm">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    Converting...
                  </div>
                )}
                <img
                  src={convertedUrl ?? sourceUrl ?? ''}
                  alt={sourceFile.name}
                  className="max-h-[460px] max-w-full object-contain rounded-md shadow-md"
                />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Original Size</p>
                  <p className="mt-0.5 text-sm font-mono font-semibold tabular-nums">
                    {formatBytes(sourceFile.size)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Converted Size</p>
                  <p className="mt-0.5 text-sm font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                    {convertedBlob ? formatBytes(convertedBlob.size) : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Difference</p>
                  <p
                    className={`mt-0.5 text-sm font-mono font-semibold tabular-nums ${
                      sizeDeltaPct <= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {convertedBlob ? `${sizeDeltaPct > 0 ? '+' : ''}${sizeDeltaPct}%` : '—'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="surface-3d rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-3">
                  Output Format
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  {FORMAT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTargetFormat(opt.value)}
                      className={`text-left rounded-xl p-3 border transition-all ${
                        targetFormat === opt.value
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/50'
                          : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                      }`}
                    >
                      <span className="block font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {opt.label}
                      </span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {targetFormat !== 'png' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Quality
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-500">{quality}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={100}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="ns-slider w-full"
                  />
                </div>
              )}

              {(targetFormat === 'jpg' || targetFormat === 'jpeg') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                    Transparent Area Fill
                  </label>
                  <div className="flex items-center gap-2">
                    {['#ffffff', '#000000', '#2563eb'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setBgFill(hex)}
                        className={`w-8 h-8 rounded-lg border-2 transition-transform ${
                          bgFill === hex ? 'border-blue-600 scale-105' : 'border-slate-300 dark:border-slate-700'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Fill color ${hex}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={bgFill}
                      onChange={(e) => setBgFill(e.target.value)}
                      className="w-8 h-8 rounded-lg cursor-pointer bg-transparent"
                      aria-label="Custom background fill"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!convertedBlob || converting}
                onClick={handleDownload}
                className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
              >
                <Download className="w-4 h-4" />
                Download {targetFormat.toUpperCase()}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
