import { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { Check, Download, FolderArchive, Loader2 } from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import {
  destroyPdfDocument,
  loadPdfDocument,
  renderPdfPageToBlob,
  renderPdfPageToCanvas,
  type PdfDocHandle,
} from '../../lib/pdfEngine';
import { downloadBlob, formatBytes, sanitizeBaseName, stripExtension } from '../../lib/formatUtils';
import type { RecentFileEntry, ToastType } from '../../types';

interface PageThumb {
  pageNumber: number;
  url: string;
  selected: boolean;
}

interface Props {
  format: 'jpg' | 'jpeg' | 'png';
  toolId: 'pdf-to-jpg' | 'pdf-to-jpeg' | 'pdf-to-png';
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function PdfToImageTool({ format, toolId, onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP[toolId];
  const docRef = useRef<PdfDocHandle | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<PageThumb[]>([]);
  const [dpi, setDpi] = useState(150);
  const [quality, setQuality] = useState(format === 'png' ? 100 : 90);
  const [loading, setLoading] = useState(false);
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [downloadingPage, setDownloadingPage] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      destroyPdfDocument(docRef.current);
      docRef.current = null;
    };
  }, []);

  const resetFile = async () => {
    await destroyPdfDocument(docRef.current);
    docRef.current = null;
    setFile(null);
    setPages([]);
    setProgress(null);
  };

  const handleFiles = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    await resetFile();
    setLoading(true);

    try {
      const buf = await picked.arrayBuffer();
      const doc = await loadPdfDocument(buf);
      docRef.current = doc;
      setFile(picked);

      const thumbs: PageThumb[] = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const { canvas } = await renderPdfPageToCanvas(doc, p, { maxWidth: 260 });
        thumbs.push({
          pageNumber: p,
          url: canvas.toDataURL('image/jpeg', 0.78),
          selected: true,
        });
        canvas.width = 0;
        canvas.height = 0;
        setPages([...thumbs]);
      }

      onNotify('success', `Loaded ${doc.numPages} page${doc.numPages !== 1 ? 's' : ''}`, picked.name);
    } catch (err) {
      await resetFile();
      onNotify(
        'error',
        'Could not read PDF',
        err instanceof Error ? err.message : 'The PDF may be encrypted or corrupted.'
      );
    } finally {
      setLoading(false);
    }
  };

  const togglePage = (pageNumber: number) => {
    setPages((prev) =>
      prev.map((p) => (p.pageNumber === pageNumber ? { ...p, selected: !p.selected } : p))
    );
  };

  const selectAll = (val: boolean) => {
    setPages((prev) => prev.map((p) => ({ ...p, selected: val })));
  };

  const selectedPages = pages.filter((p) => p.selected);

  const handleDownloadSingle = async (pageNumber: number) => {
    if (!docRef.current || !file) return;
    setDownloadingPage(pageNumber);
    try {
      const { blob, width, height } = await renderPdfPageToBlob(
        docRef.current,
        pageNumber,
        format,
        dpi,
        quality
      );
      const base = sanitizeBaseName(stripExtension(file.name));
      const filename = `${base}-page-${pageNumber}.${format}`;
      downloadBlob(blob, filename);
      onRecordRecent({
        fileName: filename,
        toolId,
        toolName: tool.name,
        actionSummary: `Page ${pageNumber} · ${width}×${height} px · ${dpi} DPI`,
        originalSize: file.size,
        outputSize: blob.size,
      });
      onNotify('success', `Downloaded page ${pageNumber}`, `${formatBytes(blob.size)}`);
    } catch (err) {
      onNotify('error', 'Page conversion failed', err instanceof Error ? err.message : undefined);
    } finally {
      setDownloadingPage(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!docRef.current || !file || selectedPages.length === 0) return;
    setConverting(true);
    setProgress({ current: 0, total: selectedPages.length });

    try {
      const zip = new JSZip();
      const base = sanitizeBaseName(stripExtension(file.name));
      let totalOutputSize = 0;

      for (let i = 0; i < selectedPages.length; i++) {
        const pNum = selectedPages[i].pageNumber;
        const { blob } = await renderPdfPageToBlob(docRef.current, pNum, format, dpi, quality);
        totalOutputSize += blob.size;
        zip.file(`${base}-page-${String(pNum).padStart(3, '0')}.${format}`, blob);
        setProgress({ current: i + 1, total: selectedPages.length });
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipName = `${base}-${format}-pages.zip`;
      downloadBlob(zipBlob, zipName);
      onRecordRecent({
        fileName: zipName,
        toolId,
        toolName: tool.name,
        actionSummary: `${selectedPages.length} ${format.toUpperCase()} pages · ${dpi} DPI`,
        originalSize: file.size,
        outputSize: zipBlob.size || totalOutputSize,
      });
      onNotify(
        'success',
        `ZIP downloaded (${selectedPages.length} pages)`,
        `${zipName} (${formatBytes(zipBlob.size)})`
      );
    } catch (err) {
      onNotify('error', 'ZIP export failed', err instanceof Error ? err.message : undefined);
    } finally {
      setConverting(false);
      setProgress(null);
    }
  };

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          file && (
            <button
              type="button"
              onClick={resetFile}
              className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
            >
              Change PDF
            </button>
          )
        }
      />

      {!file ? (
        <div className="space-y-4">
          <DropZone
            accept=".pdf,application/pdf"
            allowedExtensions={['pdf']}
            label={`Drop a PDF to convert to ${format.toUpperCase()}`}
            hint={`Preview every page, select specific pages or all pages, pick resolution (DPI), and export individual ${format.toUpperCase()} images or a ZIP file.`}
            onFiles={handleFiles}
            onError={(msg) => onNotify('error', 'Upload rejected', msg)}
          />
          {loading && (
            <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Rendering page previews...
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {file.name} · {selectedPages.length} of {pages.length} selected
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => selectAll(true)}
                  className="btn-secondary-3d rounded-lg px-3 py-1.5 text-xs font-semibold"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => selectAll(false)}
                  className="btn-secondary-3d rounded-lg px-3 py-1.5 text-xs font-semibold"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {pages.map((p) => (
                <div
                  key={p.pageNumber}
                  onClick={() => togglePage(p.pageNumber)}
                  className={`group rounded-xl border p-2.5 cursor-pointer transition-all ${
                    p.selected
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/35 shadow-sm'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 opacity-75 hover:opacity-100'
                  }`}
                >
                  <div className="relative aspect-[3/4] rounded-lg overflow-hidden bg-white border border-slate-200 dark:border-slate-700 mb-2">
                    <img
                      src={p.url}
                      alt={`Page ${p.pageNumber}`}
                      className="w-full h-full object-contain"
                    />
                    <span
                      className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center border transition-colors ${
                        p.selected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white/90 border-slate-300 text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                    <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[11px] font-mono tabular-nums">
                      p.{p.pageNumber}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={downloadingPage === p.pageNumber || converting}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadSingle(p.pageNumber);
                    }}
                    className="btn-secondary-3d w-full inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold"
                  >
                    {downloadingPage === p.pageNumber ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    .{format.toUpperCase()}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="surface-3d rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {format.toUpperCase()} Export Settings
              </h2>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Output Resolution (DPI)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[72, 96, 150, 200, 300].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDpi(val)}
                      className={`py-2 rounded-lg text-xs font-mono font-semibold tabular-nums transition-all border ${
                        dpi === val
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              {format !== 'png' ? (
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
                    min={20}
                    max={100}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="ns-slider w-full"
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  PNG uses lossless compression. Increase DPI above for sharper print-grade text and vector lines.
                </p>
              )}

              {converting && progress && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span>Rendering pages...</span>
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

              <button
                type="button"
                disabled={converting || selectedPages.length === 0}
                onClick={handleDownloadZip}
                className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
              >
                {converting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FolderArchive className="w-4 h-4" />
                )}
                {converting
                  ? 'Creating ZIP...'
                  : `Download ${selectedPages.length} Page${selectedPages.length !== 1 ? 's' : ''} (ZIP)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
