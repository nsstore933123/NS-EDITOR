import { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import { canvasToBlob, loadImageElement, loadImageFile } from '../../lib/imageEngine';
import { downloadBlob, formatBytes, stripExtension } from '../../lib/formatUtils';
import type { RecentFileEntry, SupportedImageFormat, ToastType } from '../../types';

const RATIOS = [
  { label: 'Free', value: 0 },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '16:9', value: 16 / 9 },
  { label: '3:2', value: 3 / 2 },
  { label: '4:5', value: 4 / 5 },
  { label: '35:45', value: 35 / 45 },
];

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function CropEditorTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['crop-editor'];
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{
    mode: 'move' | 'se' | 'nw' | 'ne' | 'sw';
    startX: number;
    startY: number;
    init: { x: number; y: number; w: number; h: number };
  } | null>(null);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [origW, setOrigW] = useState(0);
  const [origH, setOrigH] = useState(0);
  const [crop, setCrop] = useState({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }); // normalized 0..1
  const [aspect, setAspect] = useState(0);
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
      setCrop({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
      setAspect(0);
    } catch (err) {
      onNotify('error', 'Load failed', err instanceof Error ? err.message : undefined);
    }
  };

  const applyAspect = (ratio: number) => {
    setAspect(ratio);
    if (ratio === 0 || origW === 0 || origH === 0) return;
    const imgRatio = origW / origH;
    let w = 0.8;
    let h = (w * imgRatio) / ratio;
    if (h > 0.85) {
      h = 0.85;
      w = (h * ratio) / imgRatio;
    }
    setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  };

  const beginDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'se' | 'nw' | 'ne' | 'sw'
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragState.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      init: { ...crop },
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const ds = dragState.current;
    const stage = stageRef.current;
    if (!ds || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - ds.startX) / rect.width;
    const dy = (e.clientY - ds.startY) / rect.height;
    const init = ds.init;
    const minSize = 0.05;

    if (ds.mode === 'move') {
      const nx = Math.max(0, Math.min(1 - init.w, init.x + dx));
      const ny = Math.max(0, Math.min(1 - init.h, init.y + dy));
      setCrop({ x: nx, y: ny, w: init.w, h: init.h });
      return;
    }

    let x = init.x;
    let y = init.y;
    let w = init.w;
    let h = init.h;

    if (ds.mode === 'se') {
      w = Math.max(minSize, Math.min(1 - init.x, init.w + dx));
      h = Math.max(minSize, Math.min(1 - init.y, init.h + dy));
    } else if (ds.mode === 'sw') {
      const nextX = Math.max(0, Math.min(init.x + init.w - minSize, init.x + dx));
      w = init.x + init.w - nextX;
      x = nextX;
      h = Math.max(minSize, Math.min(1 - init.y, init.h + dy));
    } else if (ds.mode === 'ne') {
      w = Math.max(minSize, Math.min(1 - init.x, init.w + dx));
      const nextY = Math.max(0, Math.min(init.y + init.h - minSize, init.y + dy));
      h = init.y + init.h - nextY;
      y = nextY;
    } else if (ds.mode === 'nw') {
      const nextX = Math.max(0, Math.min(init.x + init.w - minSize, init.x + dx));
      const nextY = Math.max(0, Math.min(init.y + init.h - minSize, init.y + dy));
      w = init.x + init.w - nextX;
      h = init.y + init.h - nextY;
      x = nextX;
      y = nextY;
    }

    if (aspect > 0 && origW > 0 && origH > 0) {
      const imgRatio = origW / origH;
      const desiredH = (w * imgRatio) / aspect;
      if (y + desiredH <= 1 && desiredH >= minSize) {
        h = desiredH;
      } else {
        h = Math.min(1 - y, Math.max(minSize, desiredH));
        w = (h * aspect) / imgRatio;
      }
    }

    setCrop({ x, y, w, h });
  };

  const endDrag = () => {
    dragState.current = null;
  };

  const pxX = Math.round(crop.x * origW);
  const pxY = Math.round(crop.y * origH);
  const pxW = Math.max(1, Math.round(crop.w * origW));
  const pxH = Math.max(1, Math.round(crop.h * origH));

  const setPixelField = (field: 'x' | 'y' | 'w' | 'h', val: number) => {
    if (origW <= 0 || origH <= 0) return;
    const safe = Math.max(0, val || 0);
    setCrop((prev) => {
      const cur = {
        x: Math.round(prev.x * origW),
        y: Math.round(prev.y * origH),
        w: Math.round(prev.w * origW),
        h: Math.round(prev.h * origH),
      };
      cur[field] = safe;
      cur.x = Math.max(0, Math.min(origW - 1, cur.x));
      cur.y = Math.max(0, Math.min(origH - 1, cur.y));
      cur.w = Math.max(1, Math.min(origW - cur.x, cur.w));
      cur.h = Math.max(1, Math.min(origH - cur.y, cur.h));
      return {
        x: cur.x / origW,
        y: cur.y / origH,
        w: cur.w / origW,
        h: cur.h / origH,
      };
    });
  };

  const handleDownload = async () => {
    if (!sourceUrl || !sourceFile) return;
    try {
      const img = await loadImageElement(sourceUrl);
      const canvas = document.createElement('canvas');
      canvas.width = pxW;
      canvas.height = pxH;
      const ctx = canvas.getContext('2d')!;
      if (outputFormat === 'jpg' || outputFormat === 'jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pxW, pxH);
      }
      ctx.drawImage(img, pxX, pxY, pxW, pxH, 0, 0, pxW, pxH);
      const blob = await canvasToBlob(canvas, outputFormat, quality);
      canvas.width = 0;
      canvas.height = 0;

      const outName = `${stripExtension(sourceFile.name)}-cropped.${outputFormat}`;
      downloadBlob(blob, outName);
      onRecordRecent({
        fileName: outName,
        toolId: 'crop-editor',
        toolName: tool.name,
        actionSummary: `${pxW}×${pxH} px`,
        originalSize: sourceFile.size,
        outputSize: blob.size,
      });
      onNotify('success', 'Cropped image downloaded', `${outName} (${formatBytes(blob.size)})`);
    } catch (err) {
      onNotify('error', 'Crop failed', err instanceof Error ? err.message : undefined);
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
                  setAspect(0);
                  setCrop({ x: 0, y: 0, w: 1, h: 1 });
                }}
                className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Select Full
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
          label="Drop an image to crop"
          hint="Drag the crop handles or lock standard aspect ratios like 1:1, 4:3, 16:9, or Passport 35:45 with rule-of-thirds guides."
          onFiles={handleFiles}
          onError={(msg) => onNotify('error', 'Upload rejected', msg)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <div className="surface-3d rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3 text-xs font-mono tabular-nums text-slate-500">
                <span>
                  Original: {origW} × {origH} px
                </span>
                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                  Crop: {pxW} × {pxH} px
                </span>
              </div>

              <div className="checkerboard-bg rounded-xl p-4 flex items-center justify-center min-h-[380px] border border-slate-200 dark:border-slate-800 select-none">
                <div
                  ref={stageRef}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  className="relative inline-block overflow-hidden rounded-lg shadow-lg touch-none"
                >
                  <img
                    src={sourceUrl ?? ''}
                    alt="Crop source"
                    draggable={false}
                    className="block max-h-[500px] max-w-full w-auto h-auto pointer-events-none"
                  />

                  {/* Crop Box */}
                  <div
                    onPointerDown={(e) => beginDrag(e, 'move')}
                    className="absolute border-2 border-blue-500 cursor-move shadow-[0_0_0_9999px_rgba(9,13,22,0.52)]"
                    style={{
                      left: `${crop.x * 100}%`,
                      top: `${crop.y * 100}%`,
                      width: `${crop.w * 100}%`,
                      height: `${crop.h * 100}%`,
                    }}
                  >
                    {/* Rule of thirds guides */}
                    <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
                      {Array.from({ length: 9 }).map((_, idx) => (
                        <div key={idx} className="border border-white/30" />
                      ))}
                    </div>

                    {/* Corner Handles */}
                    <span
                      onPointerDown={(e) => beginDrag(e, 'nw')}
                      className="absolute -top-2 -left-2 w-4 h-4 rounded-sm bg-white border-2 border-blue-600 cursor-nwse-resize"
                    />
                    <span
                      onPointerDown={(e) => beginDrag(e, 'ne')}
                      className="absolute -top-2 -right-2 w-4 h-4 rounded-sm bg-white border-2 border-blue-600 cursor-nesw-resize"
                    />
                    <span
                      onPointerDown={(e) => beginDrag(e, 'sw')}
                      className="absolute -bottom-2 -left-2 w-4 h-4 rounded-sm bg-white border-2 border-blue-600 cursor-nesw-resize"
                    />
                    <span
                      onPointerDown={(e) => beginDrag(e, 'se')}
                      className="absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-white border-2 border-blue-600 cursor-nwse-resize"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="surface-3d rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Aspect Ratio
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {RATIOS.map((r) => (
                    <button
                      key={r.label}
                      type="button"
                      onClick={() => applyAspect(r.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border ${
                        aspect === r.value
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Exact Area (px)
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                  <NumberField label="Left (X)" value={pxX} onChange={(v) => setPixelField('x', v)} />
                  <NumberField label="Top (Y)" value={pxY} onChange={(v) => setPixelField('y', v)} />
                  <NumberField label="Width" value={pxW} onChange={(v) => setPixelField('w', v)} />
                  <NumberField label="Height" value={pxH} onChange={(v) => setPixelField('h', v)} />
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
                Crop &amp; Download
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <label className="block text-[11px] text-slate-500 mb-1">{label}</label>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
      />
    </div>
  );
}
