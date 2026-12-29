import { useEffect, useRef, useState } from 'react';
import {
  Crop,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  RotateCcw,
  RotateCw,
  SplitSquareHorizontal,
  Unlock,
} from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import { applySharpen, canvasToBlob, loadImageElement, loadImageFile } from '../../lib/imageEngine';
import { downloadBlob, formatBytes, stripExtension } from '../../lib/formatUtils';
import type { RecentFileEntry, SupportedImageFormat, ToastType } from '../../types';

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function PixelEditorTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['pixel-editor'];
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [origW, setOrigW] = useState(0);
  const [origH, setOrigH] = useState(0);

  // Dimensions & transforms
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [lockRatio, setLockRatio] = useState(true);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);

  // Tone adjustments
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [sharpness, setSharpness] = useState(0);

  // Crop percentage rectangle
  const [cropActive, setCropActive] = useState(false);
  const [cropBox, setCropBox] = useState({ x: 10, y: 10, w: 80, h: 80 }); // percent of current canvas

  // Export & comparison
  const [outputFormat, setOutputFormat] = useState<SupportedImageFormat>('png');
  const [quality, setQuality] = useState(92);
  const [compareMode, setCompareMode] = useState(false);
  const [splitPos, setSplitPos] = useState(50);

  const [editedUrl, setEditedUrl] = useState<string | null>(null);
  const [editedSize, setEditedSize] = useState<number>(0);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (editedUrl) URL.revokeObjectURL(editedUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFiles = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    try {
      const meta = await loadImageFile(picked);
      const img = await loadImageElement(meta.url);
      imgRef.current = img;

      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      setSourceFile(meta.file);
      setSourceUrl(meta.url);
      setOrigW(meta.width);
      setOrigH(meta.height);
      setWidth(meta.width);
      setHeight(meta.height);
      resetAdjustmentsOnly();
    } catch (err) {
      onNotify('error', 'Load failed', err instanceof Error ? err.message : undefined);
    }
  };

  const resetAdjustmentsOnly = () => {
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setSharpness(0);
    setCropActive(false);
    setCropBox({ x: 10, y: 10, w: 80, h: 80 });
  };

  const handleResetAll = () => {
    setWidth(origW);
    setHeight(origH);
    resetAdjustmentsOnly();
    onNotify('info', 'Reset to original image');
  };

  const [committedCrop, setCommittedCrop] = useState<{ x: number; y: number; w: number; h: number } | null>(
    null
  );

  const effectiveRatio = (() => {
    const baseW = rotation % 180 === 0 ? origW : origH;
    const baseH = rotation % 180 === 0 ? origH : origW;
    const cw = committedCrop ? baseW * committedCrop.w : baseW;
    const ch = committedCrop ? baseH * committedCrop.h : baseH;
    return ch > 0 ? cw / ch : 1;
  })();

  const handleWidthChange = (nextW: number) => {
    const safeW = Math.max(1, Math.min(10000, Math.round(nextW || 1)));
    setWidth(safeW);
    if (lockRatio && effectiveRatio > 0) {
      setHeight(Math.max(1, Math.round(safeW / effectiveRatio)));
    }
  };

  const handleHeightChange = (nextH: number) => {
    const safeH = Math.max(1, Math.min(10000, Math.round(nextH || 1)));
    setHeight(safeH);
    if (lockRatio && effectiveRatio > 0) {
      setWidth(Math.max(1, Math.round(safeH * effectiveRatio)));
    }
  };

  const handleRotate = (deg: number) => {
    const nextRot = (rotation + deg + 3600) % 360;
    const wasSwapped = rotation % 180 !== 0;
    const willSwap = nextRot % 180 !== 0;
    setRotation(nextRot);
    if (wasSwapped !== willSwap) {
      setWidth(height);
      setHeight(width);
      setCommittedCrop(null);
    }
  };

  const applyCrop = () => {
    const cw = Math.max(1, Math.round((width * cropBox.w) / 100));
    const ch = Math.max(1, Math.round((height * cropBox.h) / 100));
    setWidth(cw);
    setHeight(ch);
    setCropActive(false);
    setCommittedCrop((prev) => {
      if (!prev) {
        return { x: cropBox.x / 100, y: cropBox.y / 100, w: cropBox.w / 100, h: cropBox.h / 100 };
      }
      return {
        x: prev.x + (cropBox.x / 100) * prev.w,
        y: prev.y + (cropBox.y / 100) * prev.h,
        w: (cropBox.w / 100) * prev.w,
        h: (cropBox.h / 100) * prev.h,
      };
    });
    setCropBox({ x: 10, y: 10, w: 80, h: 80 });
    onNotify('success', 'Crop applied');
  };

  // Render preview canvas whenever parameters change
  useEffect(() => {
    if (!imgRef.current || width < 1 || height < 1) return;
    let cancelled = false;

    const timer = setTimeout(async () => {
      const img = imgRef.current!;
      const previewScale = Math.min(1, 1400 / Math.max(width, height));
      const pw = Math.max(1, Math.round(width * previewScale));
      const ph = Math.max(1, Math.round(height * previewScale));

      const canvas = renderEditedCanvas(img, pw, ph, {
        rotation,
        flipH,
        flipV,
        brightness,
        contrast,
        saturation,
        sharpness,
        crop: committedCrop,
        outputFormat,
      });

      const blob = await canvasToBlob(canvas, outputFormat, quality);
      canvas.width = 0;
      canvas.height = 0;

      if (cancelled) return;
      setEditedSize(blob.size);
      setEditedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
    }, 90);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    sourceUrl,
    width,
    height,
    rotation,
    flipH,
    flipV,
    brightness,
    contrast,
    saturation,
    sharpness,
    committedCrop,
    outputFormat,
    quality,
  ]);

  const handleDownload = async () => {
    if (!imgRef.current || !sourceFile) return;
    const canvas = renderEditedCanvas(imgRef.current, width, height, {
      rotation,
      flipH,
      flipV,
      brightness,
      contrast,
      saturation,
      sharpness,
      crop: committedCrop,
      outputFormat,
    });
    const blob = await canvasToBlob(canvas, outputFormat, quality);
    canvas.width = 0;
    canvas.height = 0;
    const outName = `${stripExtension(sourceFile.name)}-edited.${outputFormat}`;
    downloadBlob(blob, outName);
    onRecordRecent({
      fileName: outName,
      toolId: 'pixel-editor',
      toolName: tool.name,
      actionSummary: `${width}×${height} px · ${rotation}°`,
      originalSize: sourceFile.size,
      outputSize: blob.size,
    });
    onNotify('success', 'Edited image downloaded', `${outName} (${formatBytes(blob.size)})`);
  };

  const fullReset = () => {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (editedUrl) URL.revokeObjectURL(editedUrl);
    imgRef.current = null;
    setSourceFile(null);
    setSourceUrl(null);
    setEditedUrl(null);
    setCommittedCrop(null);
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
                onClick={() => setCompareMode((v) => !v)}
                className={`btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                  compareMode ? 'ring-2 ring-blue-500 text-blue-700 dark:text-blue-400' : ''
                }`}
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                Before / After
              </button>
              <button
                type="button"
                onClick={() => {
                  setCommittedCrop(null);
                  handleResetAll();
                }}
                className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={fullReset}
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
          label="Drop an image to edit pixels & color"
          hint="Control exact pixel dimensions, lock aspect ratio, crop, rotate, flip, adjust brightness, contrast, saturation, and sharpness."
          onFiles={handleFiles}
          onError={(msg) => onNotify('error', 'Upload rejected', msg)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Canvas Preview */}
          <div className="lg:col-span-8 space-y-4">
            <div className="surface-3d rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>
                  Original: {origW} × {origH} px ({formatBytes(sourceFile.size)})
                </span>
                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                  Output: {width} × {height} px (~{formatBytes(editedSize)})
                </span>
              </div>

              <div className="checkerboard-bg relative rounded-xl p-4 flex items-center justify-center min-h-[380px] max-h-[540px] overflow-hidden border border-slate-200 dark:border-slate-800">
                {compareMode && sourceUrl && editedUrl ? (
                  <div className="relative inline-block max-w-full max-h-[480px] select-none overflow-hidden rounded-lg shadow-lg">
                    <img
                      src={editedUrl}
                      alt="After edit"
                      className="block max-h-[480px] max-w-full object-contain"
                    />
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
                    >
                      <img
                        src={sourceUrl}
                        alt="Before edit"
                        className="block max-h-[480px] w-full h-full object-contain bg-slate-900/10"
                      />
                    </div>
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)] pointer-events-none"
                      style={{ left: `${splitPos}%` }}
                    />
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[11px] font-semibold">
                      Original
                    </span>
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-blue-600/90 text-white text-[11px] font-semibold">
                      Edited
                    </span>
                  </div>
                ) : (
                  <div className="relative inline-block">
                    <img
                      src={editedUrl ?? sourceUrl ?? ''}
                      alt="Edited preview"
                      className="block max-h-[480px] max-w-full object-contain rounded-lg shadow-lg"
                    />
                    {cropActive && (
                      <div
                        className="absolute border-2 border-blue-500 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)] pointer-events-none"
                        style={{
                          left: `${cropBox.x}%`,
                          top: `${cropBox.y}%`,
                          width: `${cropBox.w}%`,
                          height: `${cropBox.h}%`,
                        }}
                      />
                    )}
                  </div>
                )}
              </div>

              {compareMode && (
                <div className="mt-3 flex items-center gap-3">
                  <span className="text-xs font-medium text-slate-500">Original</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={splitPos}
                    onChange={(e) => setSplitPos(Number(e.target.value))}
                    className="ns-slider flex-1"
                  />
                  <span className="text-xs font-medium text-blue-600 dark:text-blue-400">Edited</span>
                </div>
              )}

              {cropActive && (
                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(['x', 'y', 'w', 'h'] as const).map((k) => (
                      <label key={k} className="block">
                        <span className="text-[11px] font-semibold uppercase text-slate-500">
                          {k === 'x' ? 'Left %' : k === 'y' ? 'Top %' : k === 'w' ? 'Width %' : 'Height %'}
                        </span>
                        <input
                          type="range"
                          min={k === 'w' || k === 'h' ? 10 : 0}
                          max={k === 'w' ? 100 - cropBox.x : k === 'h' ? 100 - cropBox.y : 90}
                          value={cropBox[k]}
                          onChange={(e) =>
                            setCropBox((prev) => ({
                              ...prev,
                              [k]: Number(e.target.value),
                            }))
                          }
                          className="ns-slider w-full mt-1"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCropActive(false)}
                      className="btn-secondary-3d rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={applyCrop}
                      className="btn-primary-3d rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                    >
                      Apply Crop
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="lg:col-span-4 space-y-4">
            <div className="surface-3d rounded-2xl p-5 space-y-5">
              {/* Pixel Dimensions */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Pixel Dimensions
                  </h2>
                  <button
                    type="button"
                    onClick={() => setLockRatio((l) => !l)}
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg transition-colors ${
                      lockRatio
                        ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                        : 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    {lockRatio ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    {lockRatio ? 'Locked' : 'Unlocked'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Width (px)</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={width}
                      onChange={(e) => handleWidthChange(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Height (px)</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={height}
                      onChange={(e) => handleHeightChange(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Transform Actions */}
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Transform
                </h2>
                <div className="grid grid-cols-5 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRotate(-90)}
                    className="btn-secondary-3d py-2 rounded-lg flex items-center justify-center"
                    title="Rotate 90° left"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRotate(90)}
                    className="btn-secondary-3d py-2 rounded-lg flex items-center justify-center"
                    title="Rotate 90° right"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipH((f) => !f)}
                    className={`btn-secondary-3d py-2 rounded-lg flex items-center justify-center ${
                      flipH ? 'ring-2 ring-blue-500 text-blue-600' : ''
                    }`}
                    title="Flip horizontal"
                  >
                    <FlipHorizontal2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipV((f) => !f)}
                    className={`btn-secondary-3d py-2 rounded-lg flex items-center justify-center ${
                      flipV ? 'ring-2 ring-blue-500 text-blue-600' : ''
                    }`}
                    title="Flip vertical"
                  >
                    <FlipVertical2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCropActive((c) => !c)}
                    className={`btn-secondary-3d py-2 rounded-lg flex items-center justify-center ${
                      cropActive ? 'ring-2 ring-blue-500 text-blue-600' : ''
                    }`}
                    title="Crop image"
                  >
                    <Crop className="w-4 h-4" />
                  </button>
                </div>
                <div className="mt-2 flex gap-1.5">
                  {[90, 180, 270].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => handleRotate(deg)}
                      className="btn-secondary-3d flex-1 py-1.5 rounded-lg text-[11px] font-mono font-semibold"
                    >
                      +{deg}°
                    </button>
                  ))}
                </div>
              </div>

              {/* Tone Adjustments */}
              <div className="space-y-3">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Image Adjustments
                </h2>
                <SliderField label="Brightness" value={brightness} min={25} max={200} unit="%" onChange={setBrightness} />
                <SliderField label="Contrast" value={contrast} min={25} max={200} unit="%" onChange={setContrast} />
                <SliderField label="Saturation" value={saturation} min={0} max={220} unit="%" onChange={setSaturation} />
                <SliderField label="Sharpness" value={sharpness} min={0} max={100} unit="%" onChange={setSharpness} />
              </div>

              {/* Export */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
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
                  <SliderField label="Quality" value={quality} min={20} max={100} unit="%" onChange={setQuality} />
                )}

                <button
                  type="button"
                  onClick={handleDownload}
                  className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download Edited Image
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SliderField({
  label,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</span>
        <span className="text-xs font-mono tabular-nums text-slate-500">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ns-slider w-full"
      />
    </div>
  );
}

function renderEditedCanvas(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  opts: {
    rotation: number;
    flipH: boolean;
    flipV: boolean;
    brightness: number;
    contrast: number;
    saturation: number;
    sharpness: number;
    crop: { x: number; y: number; w: number; h: number } | null;
    outputFormat: SupportedImageFormat;
  }
): HTMLCanvasElement {
  // First render transformed full image with filters
  const swapped = opts.rotation % 180 !== 0;
  const stageW = swapped ? img.naturalHeight : img.naturalWidth;
  const stageH = swapped ? img.naturalWidth : img.naturalHeight;

  const stage = document.createElement('canvas');
  stage.width = stageW;
  stage.height = stageH;
  const sctx = stage.getContext('2d')!;

  sctx.save();
  sctx.translate(stageW / 2, stageH / 2);
  sctx.rotate((opts.rotation * Math.PI) / 180);
  sctx.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1);
  sctx.filter = `brightness(${opts.brightness}%) contrast(${opts.contrast}%) saturate(${opts.saturation}%)`;
  sctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  sctx.restore();

  // Crop & resize into target canvas
  const crop = opts.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.max(0, Math.round(crop.x * stageW));
  const sy = Math.max(0, Math.round(crop.y * stageH));
  const sw = Math.max(1, Math.min(stageW - sx, Math.round(crop.w * stageW)));
  const sh = Math.max(1, Math.min(stageH - sy, Math.round(crop.h * stageH)));

  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d')!;
  if (opts.outputFormat === 'jpg' || opts.outputFormat === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(stage, sx, sy, sw, sh, 0, 0, targetW, targetH);

  stage.width = 0;
  stage.height = 0;

  if (opts.sharpness > 0) {
    applySharpen(ctx, targetW, targetH, opts.sharpness);
  }
  return out;
}
