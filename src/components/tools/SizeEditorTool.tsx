import { useEffect, useState } from 'react';
import { Download, Lock, Printer, Unlock } from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import { canvasToBlob, embedDpiMetadata, loadImageElement, loadImageFile } from '../../lib/imageEngine';
import {
  downloadBlob,
  formatBytes,
  pixelsToUnit,
  stripExtension,
  unitToPixels,
  type PhysicalUnit,
} from '../../lib/formatUtils';
import { printImageWithSize } from '../../lib/printHelper';
import type { RecentFileEntry, SupportedImageFormat, ToastType } from '../../types';

interface SizePreset {
  id: string;
  label: string;
  unit: PhysicalUnit;
  w: number;
  h: number;
  recommendedDpi: number;
}

const PRESETS: SizePreset[] = [
  { id: 'passport', label: 'Passport Photo', unit: 'mm', w: 35, h: 45, recommendedDpi: 300 },
  { id: '2x2', label: '2×2 inch', unit: 'in', w: 2, h: 2, recommendedDpi: 300 },
  { id: '3.5x4.5', label: '3.5×4.5 cm', unit: 'cm', w: 3.5, h: 4.5, recommendedDpi: 300 },
  { id: 'a4', label: 'A4', unit: 'mm', w: 210, h: 297, recommendedDpi: 150 },
  { id: 'a5', label: 'A5', unit: 'mm', w: 148, h: 210, recommendedDpi: 150 },
  { id: 'idcard', label: 'ID Card', unit: 'mm', w: 85.6, h: 53.98, recommendedDpi: 300 },
  { id: 'custom', label: 'Custom Size', unit: 'px', w: 0, h: 0, recommendedDpi: 96 },
];

const DPI_PRESETS = [72, 96, 150, 200, 300];

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function SizeEditorTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['size-editor'];
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [origW, setOrigW] = useState(0);
  const [origH, setOrigH] = useState(0);

  const [unit, setUnit] = useState<PhysicalUnit>('mm');
  const [dpi, setDpi] = useState(300);
  const [customDpi, setCustomDpi] = useState(false);
  const [targetPxW, setTargetPxW] = useState(0);
  const [targetPxH, setTargetPxH] = useState(0);
  const [lockRatio, setLockRatio] = useState(true);
  const [fitMode, setFitMode] = useState<'cover' | 'contain' | 'stretch'>('cover');
  const [activePreset, setActivePreset] = useState('custom');
  const [outputFormat, setOutputFormat] = useState<SupportedImageFormat>('jpg');
  const [quality, setQuality] = useState(94);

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
      setTargetPxW(meta.width);
      setTargetPxH(meta.height);
      setActivePreset('custom');
    } catch (err) {
      onNotify('error', 'Load failed', err instanceof Error ? err.message : undefined);
    }
  };

  const applyPreset = (preset: SizePreset) => {
    setActivePreset(preset.id);
    if (preset.id === 'custom') return;
    setUnit(preset.unit);
    setDpi(preset.recommendedDpi);
    setCustomDpi(!DPI_PRESETS.includes(preset.recommendedDpi));
    setLockRatio(false);
    setTargetPxW(unitToPixels(preset.w, preset.unit, preset.recommendedDpi, origW));
    setTargetPxH(unitToPixels(preset.h, preset.unit, preset.recommendedDpi, origH));
  };

  const displayW = pixelsToUnit(targetPxW, unit, dpi, origW);
  const displayH = pixelsToUnit(targetPxH, unit, dpi, origH);

  const handleWidthInput = (rawVal: number) => {
    setActivePreset('custom');
    const px = unitToPixels(Math.max(0.1, rawVal || 0.1), unit, dpi, origW);
    setTargetPxW(px);
    if (lockRatio && origW > 0) {
      setTargetPxH(Math.max(1, Math.round((px * origH) / origW)));
    }
  };

  const handleHeightInput = (rawVal: number) => {
    setActivePreset('custom');
    const px = unitToPixels(Math.max(0.1, rawVal || 0.1), unit, dpi, origH);
    setTargetPxH(px);
    if (lockRatio && origH > 0) {
      setTargetPxW(Math.max(1, Math.round((px * origW) / origH)));
    }
  };

  const handleDpiChange = (newDpi: number) => {
    const safeDpi = Math.max(1, Math.min(2400, Math.round(newDpi || 72)));
    if (unit === 'cm' || unit === 'in' || unit === 'mm') {
      const physW = pixelsToUnit(targetPxW, unit, dpi, origW);
      const physH = pixelsToUnit(targetPxH, unit, dpi, origH);
      setDpi(safeDpi);
      setTargetPxW(unitToPixels(physW, unit, safeDpi, origW));
      setTargetPxH(unitToPixels(physH, unit, safeDpi, origH));
    } else {
      setDpi(safeDpi);
    }
  };

  const renderResizedBlob = async (): Promise<Blob | null> => {
    if (!sourceUrl || targetPxW < 1 || targetPxH < 1) return null;
    const img = await loadImageElement(sourceUrl);
    const safeW = Math.min(8000, Math.max(1, targetPxW));
    const safeH = Math.min(8000, Math.max(1, targetPxH));

    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    if (outputFormat !== 'png' || fitMode === 'contain') {
      ctx.fillRect(0, 0, safeW, safeH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = safeW / safeH;

    if (fitMode === 'stretch') {
      ctx.drawImage(img, 0, 0, safeW, safeH);
    } else if (fitMode === 'contain') {
      let dw = safeW;
      let dh = safeH;
      let dx = 0;
      let dy = 0;
      if (imgRatio > boxRatio) {
        dh = safeW / imgRatio;
        dy = (safeH - dh) / 2;
      } else {
        dw = safeH * imgRatio;
        dx = (safeW - dw) / 2;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
    } else {
      // cover
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      if (imgRatio > boxRatio) {
        sw = img.naturalHeight * boxRatio;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = img.naturalWidth / boxRatio;
        sy = (img.naturalHeight - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, safeW, safeH);
    }

    const rawBlob = await canvasToBlob(canvas, outputFormat, quality);
    canvas.width = 0;
    canvas.height = 0;
    return embedDpiMetadata(rawBlob, dpi);
  };

  const handleDownload = async () => {
    if (!sourceFile) return;
    try {
      const blob = await renderResizedBlob();
      if (!blob) return;
      const outName = `${stripExtension(sourceFile.name)}-${targetPxW}x${targetPxH}-${dpi}dpi.${outputFormat}`;
      downloadBlob(blob, outName);
      onRecordRecent({
        fileName: outName,
        toolId: 'size-editor',
        toolName: tool.name,
        actionSummary: `${mmW}×${mmH} mm · ${dpi} DPI`,
        originalSize: sourceFile.size,
        outputSize: blob.size,
      });
      onNotify('success', 'Resized image downloaded', `${outName} (${formatBytes(blob.size)})`);
    } catch (err) {
      onNotify('error', 'Export failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handlePrint = async () => {
    try {
      const blob = await renderResizedBlob();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      await printImageWithSize(url, Number(mmW), Number(mmH), sourceFile?.name ?? 'NS EDITOR');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      onNotify('info', 'Print dialog opened', `Physical print size: ${mmW} × ${mmH} mm`);
    } catch (err) {
      onNotify('error', 'Print failed', err instanceof Error ? err.message : undefined);
    }
  };

  const mmW = ((targetPxW / dpi) * 25.4).toFixed(1);
  const mmH = ((targetPxH / dpi) * 25.4).toFixed(1);
  const cmW = ((targetPxW / dpi) * 2.54).toFixed(2);
  const cmH = ((targetPxH / dpi) * 2.54).toFixed(2);
  const inW = (targetPxW / dpi).toFixed(2);
  const inH = (targetPxH / dpi).toFixed(2);

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          sourceFile && (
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
          )
        }
      />

      {!sourceFile ? (
        <DropZone
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          allowedExtensions={['jpg', 'jpeg', 'png', 'webp']}
          label="Drop an image to resize for print or web"
          hint="Resize by pixels, percentage, cm, inches, or millimeters with custom DPI presets like Passport Photo, 2×2 inch, A4, A5, and ID Card."
          onFiles={handleFiles}
          onError={(msg) => onNotify('error', 'Upload rejected', msg)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="surface-3d rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Actual Proportion Preview
                </h2>
                <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                  {targetPxW} × {targetPxH} px · {dpi} DPI
                </span>
              </div>

              <div className="checkerboard-bg rounded-xl p-6 flex items-center justify-center min-h-[360px] border border-slate-200 dark:border-slate-800">
                <div className="flex flex-col items-center">
                  {/* Top width label */}
                  <span className="mb-2 text-xs font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300 bg-white/90 dark:bg-slate-900/90 px-2.5 py-0.5 rounded-md shadow-sm">
                    {cmW} cm · {mmW} mm · {inW} in
                  </span>

                  <div className="flex items-center gap-3">
                    <div
                      className="bg-white shadow-xl shadow-slate-900/15 dark:shadow-black/50 overflow-hidden border border-blue-500/50"
                      style={{
                        aspectRatio: `${Math.max(1, targetPxW)} / ${Math.max(1, targetPxH)}`,
                        width: targetPxW >= targetPxH ? 'min(360px, 68vw)' : 'auto',
                        height: targetPxH > targetPxW ? '320px' : 'auto',
                        maxHeight: '340px',
                        maxWidth: '400px',
                      }}
                    >
                      <img
                        src={sourceUrl ?? ''}
                        alt="Size preview"
                        className={`w-full h-full ${
                          fitMode === 'cover'
                            ? 'object-cover'
                            : fitMode === 'stretch'
                            ? 'object-fill'
                            : 'object-contain bg-white'
                        }`}
                      />
                    </div>
                  </div>

                  <span className="mt-2.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Height: {cmH} cm · {mmH} mm · {inH} in
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div>
                  <p className="text-[11px] text-slate-500">Pixels</p>
                  <p className="text-xs font-mono font-semibold tabular-nums mt-0.5">
                    {targetPxW}×{targetPxH}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Centimeters</p>
                  <p className="text-xs font-mono font-semibold tabular-nums mt-0.5">
                    {cmW}×{cmH} cm
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Millimeters</p>
                  <p className="text-xs font-mono font-semibold tabular-nums mt-0.5">
                    {mmW}×{mmH} mm
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Inches</p>
                  <p className="text-xs font-mono font-semibold tabular-nums mt-0.5">
                    {inW}×{inH} in
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="surface-3d rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Print &amp; Photo Presets
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                        activePreset === preset.id
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Unit
                </span>
                <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                  {(['px', 'percent', 'cm', 'in', 'mm'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnit(u)}
                      className={`py-1.5 text-xs font-mono font-semibold rounded-lg ${
                        unit === u
                          ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {u === 'percent' ? '%' : u}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Dimensions ({unit === 'percent' ? '%' : unit})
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
                      step="any"
                      min={0.1}
                      value={displayW}
                      onChange={(e) => handleWidthInput(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Height</label>
                    <input
                      type="number"
                      step="any"
                      min={0.1}
                      value={displayH}
                      onChange={(e) => handleHeightInput(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  DPI Resolution
                </span>
                <div className="grid grid-cols-6 gap-1">
                  {DPI_PRESETS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setCustomDpi(false);
                        handleDpiChange(d);
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-mono font-semibold border ${
                        !customDpi && dpi === d
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCustomDpi(true)}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold border ${
                      customDpi
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    ...
                  </button>
                </div>
                {customDpi && (
                  <input
                    type="number"
                    min={10}
                    max={2400}
                    value={dpi}
                    onChange={(e) => handleDpiChange(Number(e.target.value))}
                    className="mt-2 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                )}
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Fit Mode (when aspect differs)
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                  {(
                    [
                      ['cover', 'Fill / Crop'],
                      ['contain', 'Fit White'],
                      ['stretch', 'Stretch'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFitMode(val)}
                      className={`py-1.5 text-xs font-semibold rounded-lg ${
                        fitMode === val
                          ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Format</label>
                  <select
                    value={outputFormat}
                    onChange={(e) => setOutputFormat(e.target.value as SupportedImageFormat)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono uppercase"
                  >
                    <option value="jpg">JPG</option>
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WEBP</option>
                  </select>
                </div>
                {outputFormat !== 'png' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Quality ({quality}%)
                    </label>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="ns-slider w-full mt-2"
                    />
                  </div>
                )}
              </div>

              <div className="pt-2 space-y-2.5">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download Resized Image
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="btn-secondary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
                >
                  <Printer className="w-4 h-4" />
                  Print at {cmW} × {cmH} cm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
