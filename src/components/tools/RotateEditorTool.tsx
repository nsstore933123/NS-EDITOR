import { useEffect, useState } from 'react';
import {
  Download,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import { canvasToBlob, loadImageElement, loadImageFile } from '../../lib/imageEngine';
import { downloadBlob, formatBytes, stripExtension } from '../../lib/formatUtils';
import type { RecentFileEntry, SupportedImageFormat, ToastType } from '../../types';

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function RotateEditorTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['rotate-editor'];
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [origW, setOrigW] = useState(0);
  const [origH, setOrigH] = useState(0);

  const [baseAngle, setBaseAngle] = useState(0); // multiples of 90
  const [fineAngle, setFineAngle] = useState(0); // -45..45
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [bgMode, setBgMode] = useState<'transparent' | 'white' | 'black'>('transparent');
  const [outputFormat, setOutputFormat] = useState<SupportedImageFormat>('png');
  const [quality, setQuality] = useState(92);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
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
      setOrigW(meta.width);
      setOrigH(meta.height);
      setBaseAngle(0);
      setFineAngle(0);
      setFlipH(false);
      setFlipV(false);
    } catch (err) {
      onNotify('error', 'Load failed', err instanceof Error ? err.message : undefined);
    }
  };

  const totalAngle = baseAngle + fineAngle;

  const handleDownload = async () => {
    if (!sourceUrl || !sourceFile) return;
    try {
      const img = await loadImageElement(sourceUrl);
      const rad = (totalAngle * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const outW = Math.max(1, Math.round(img.naturalWidth * cos + img.naturalHeight * sin));
      const outH = Math.max(1, Math.round(img.naturalWidth * sin + img.naturalHeight * cos));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d')!;

      const effectiveFormat = outputFormat;
      if (bgMode === 'white' || effectiveFormat === 'jpg' || effectiveFormat === 'jpeg') {
        ctx.fillStyle = bgMode === 'black' ? '#000000' : '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      } else if (bgMode === 'black') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, outW, outH);
      }

      ctx.translate(outW / 2, outH / 2);
      ctx.rotate(rad);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

      const blob = await canvasToBlob(canvas, effectiveFormat, quality);
      canvas.width = 0;
      canvas.height = 0;

      const outName = `${stripExtension(sourceFile.name)}-rotated.${effectiveFormat}`;
      downloadBlob(blob, outName);
      onRecordRecent({
        fileName: outName,
        toolId: 'rotate-editor',
        toolName: tool.name,
        actionSummary: `${totalAngle}°${flipH ? ' · Flip H' : ''}${flipV ? ' · Flip V' : ''}`,
        originalSize: sourceFile.size,
        outputSize: blob.size,
      });
      onNotify('success', 'Rotated image downloaded', `${outName} (${formatBytes(blob.size)})`);
    } catch (err) {
      onNotify('error', 'Export failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          sourceFile && (
            <>
              <button
                type="button"
                onClick={() => {
                  setBaseAngle(0);
                  setFineAngle(0);
                  setFlipH(false);
                  setFlipV(false);
                }}
                className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  if (sourceUrl) URL.revokeObjectURL(sourceUrl);
                  setSourceFile(null);
                  setSourceUrl(null);
                }}
                className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Change Image
              </button>
            </>
          )
        }
      />

      {!sourceFile ? (
        <DropZone
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          allowedExtensions={['jpg', 'jpeg', 'png', 'webp']}
          label="Drop an image to rotate or flip"
          hint="Turn images by 90°, 180°, or 270°, straighten tilted scans from -45° to +45°, or mirror horizontally and vertically."
          onFiles={handleFiles}
          onError={(msg) => onNotify('error', 'Upload rejected', msg)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <div className="surface-3d rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3 text-xs font-mono tabular-nums text-slate-500">
                <span>Original: {origW} × {origH} px</span>
                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                  Angle: {totalAngle}°
                </span>
              </div>

              <div
                className={`relative rounded-xl p-10 flex items-center justify-center min-h-[420px] overflow-hidden border border-slate-200 dark:border-slate-800 ${
                  bgMode === 'white'
                    ? 'bg-white'
                    : bgMode === 'black'
                    ? 'bg-slate-950'
                    : 'checkerboard-bg'
                }`}
              >
                {/* Alignment guide overlay */}
                <div className="absolute inset-0 pointer-events-none grid grid-cols-4 grid-rows-4 opacity-25">
                  {Array.from({ length: 16 }).map((_, i) => (
                    <div key={i} className="border border-blue-500/40" />
                  ))}
                </div>

                <img
                  src={sourceUrl ?? ''}
                  alt="Rotate preview"
                  className="max-h-[340px] max-w-[78%] object-contain shadow-lg transition-transform duration-150"
                  style={{
                    transform: `rotate(${totalAngle}deg) scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="surface-3d rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Quick Rotate
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBaseAngle((a) => (a - 90 + 360) % 360)}
                    className="btn-secondary-3d py-2.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-semibold"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Left 90°
                  </button>
                  <button
                    type="button"
                    onClick={() => setBaseAngle((a) => (a + 90) % 360)}
                    className="btn-secondary-3d py-2.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-semibold"
                  >
                    <RotateCw className="w-4 h-4" />
                    Right 90°
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {[90, 180, 270].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setBaseAngle(d)}
                      className={`py-1.5 rounded-lg text-xs font-mono font-semibold border ${
                        baseAngle === d
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {d}°
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Fine Straighten
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {fineAngle > 0 ? `+${fineAngle}` : fineAngle}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  value={fineAngle}
                  onChange={(e) => setFineAngle(Number(e.target.value))}
                  className="ns-slider w-full"
                />
              </div>

              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Flip &amp; Mirror
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFlipH((f) => !f)}
                    className={`btn-secondary-3d py-2.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-semibold ${
                      flipH ? 'ring-2 ring-blue-500 text-blue-600' : ''
                    }`}
                  >
                    <FlipHorizontal2 className="w-4 h-4" />
                    Horizontal
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipV((f) => !f)}
                    className={`btn-secondary-3d py-2.5 rounded-xl inline-flex items-center justify-center gap-2 text-xs font-semibold ${
                      flipV ? 'ring-2 ring-blue-500 text-blue-600' : ''
                    }`}
                  >
                    <FlipVertical2 className="w-4 h-4" />
                    Vertical
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Corner Background
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                  {(['transparent', 'white', 'black'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBgMode(b)}
                      className={`py-1.5 text-xs font-semibold capitalize rounded-lg ${
                        bgMode === b
                          ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                {(['png', 'jpg', 'webp'] as const).map((f) => (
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
                onClick={handleDownload}
                className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
              >
                <Download className="w-4 h-4" />
                Download Rotated Image
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
