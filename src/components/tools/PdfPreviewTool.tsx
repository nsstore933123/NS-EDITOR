import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Printer,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import {
  destroyPdfDocument,
  loadPdfDocument,
  renderPdfPageToCanvas,
  type PdfDocHandle,
} from '../../lib/pdfEngine';
import { downloadBlob, formatBytes } from '../../lib/formatUtils';
import { printPdfBlob } from '../../lib/printHelper';
import type { RecentFileEntry, ToastType } from '../../types';

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function PdfPreviewTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['pdf-preview'];
  const docRef = useRef<PdfDocHandle | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1.2);
  const [rotation, setRotation] = useState(0);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [pageMeta, setPageMeta] = useState<{ wPt: number; hPt: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    return () => {
      destroyPdfDocument(docRef.current);
      docRef.current = null;
    };
  }, []);

  const handleFiles = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    await destroyPdfDocument(docRef.current);
    docRef.current = null;
    setLoading(true);
    setThumbs([]);

    try {
      const buf = await picked.arrayBuffer();
      const doc = await loadPdfDocument(buf);
      docRef.current = doc;
      setFile(picked);
      setPageCount(doc.numPages);
      setCurrentPage(1);
      setRotation(0);

      const list: string[] = [];
      const limit = Math.min(doc.numPages, 40);
      for (let p = 1; p <= limit; p++) {
        const { canvas } = await renderPdfPageToCanvas(doc, p, { maxWidth: 130 });
        list.push(canvas.toDataURL('image/jpeg', 0.7));
        canvas.width = 0;
        canvas.height = 0;
      }
      setThumbs(list);
      onRecordRecent({
        fileName: picked.name,
        toolId: 'pdf-preview',
        toolName: tool.name,
        actionSummary: `Previewed ${doc.numPages} page${doc.numPages !== 1 ? 's' : ''}`,
        originalSize: picked.size,
      });
    } catch (err) {
      onNotify('error', 'Could not open PDF', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const renderCurrent = async () => {
      if (!docRef.current || !canvasHostRef.current || currentPage < 1) return;
      setRendering(true);
      try {
        const { canvas, widthPt, heightPt } = await renderPdfPageToCanvas(
          docRef.current,
          currentPage,
          { scale: zoom, rotationOffset: rotation }
        );
        if (cancelled || !canvasHostRef.current) {
          canvas.width = 0;
          canvas.height = 0;
          return;
        }
        canvas.className = 'shadow-xl shadow-slate-900/15 dark:shadow-black/50 bg-white rounded-md max-w-none';
        canvasHostRef.current.innerHTML = '';
        canvasHostRef.current.appendChild(canvas);
        setPageMeta({ wPt: widthPt, hPt: heightPt });
      } catch (err) {
        if (!cancelled) {
          onNotify('error', 'Page render failed', err instanceof Error ? err.message : undefined);
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };
    renderCurrent();
    return () => {
      cancelled = true;
    };
  }, [currentPage, zoom, rotation, file, onNotify]);

  const handleReset = async () => {
    await destroyPdfDocument(docRef.current);
    docRef.current = null;
    setFile(null);
    setThumbs([]);
    setPageCount(0);
    setPageMeta(null);
  };

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          file && (
            <>
              <button
                type="button"
                onClick={handleReset}
                className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Open Another
              </button>
              <button
                type="button"
                onClick={() => downloadBlob(file, file.name)}
                className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => printPdfBlob(file)}
                className="btn-primary-3d inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            </>
          )
        }
      />

      {!file ? (
        <div className="space-y-4">
          <DropZone
            accept=".pdf,application/pdf"
            allowedExtensions={['pdf']}
            label="Drop a PDF to preview"
            hint="Inspect every page with thumbnail navigation, zoom controls, rotation preview, and document dimensions."
            onFiles={handleFiles}
            onError={(msg) => onNotify('error', 'Upload rejected', msg)}
          />
          {loading && (
            <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Loading PDF...
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="surface-3d rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="btn-secondary-3d p-2 rounded-lg"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5 text-sm font-mono tabular-nums">
                <input
                  type="number"
                  min={1}
                  max={pageCount}
                  value={currentPage}
                  onChange={(e) => {
                    const v = Number.parseInt(e.target.value, 10);
                    if (v >= 1 && v <= pageCount) setCurrentPage(v);
                  }}
                  className="w-14 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 text-sm"
                />
                <span className="text-slate-500">/ {pageCount}</span>
              </div>
              <button
                type="button"
                disabled={currentPage >= pageCount}
                onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
                className="btn-secondary-3d p-2 rounded-lg"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.2).toFixed(2))))}
                className="btn-secondary-3d p-2 rounded-lg"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="w-14 text-center text-xs font-mono font-semibold tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.2).toFixed(2))))}
                className="btn-secondary-3d p-2 rounded-lg"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="btn-secondary-3d p-2 rounded-lg ml-1"
                aria-label="Rotate view"
                title="Rotate view 90°"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {formatBytes(file.size)}
              {pageMeta &&
                ` · ${(pageMeta.wPt * 0.352778).toFixed(0)} × ${(pageMeta.hPt * 0.352778).toFixed(0)} mm`}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <aside className="lg:col-span-3 surface-3d rounded-2xl p-3 max-h-[68vh] overflow-y-auto">
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-2 gap-2.5">
                {thumbs.map((t, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setCurrentPage(i + 1)}
                    className={`rounded-xl p-1.5 border text-center transition-all ${
                      currentPage === i + 1
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                    }`}
                  >
                    <div className="aspect-[3/4] rounded-md overflow-hidden bg-white">
                      <img src={t} alt={`Page ${i + 1}`} className="w-full h-full object-contain" />
                    </div>
                    <span className="mt-1 block text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {i + 1}
                    </span>
                  </button>
                ))}
              </div>
            </aside>

            <div className="lg:col-span-9 surface-3d rounded-2xl p-4 sm:p-6 min-h-[520px] max-h-[72vh] overflow-auto bg-slate-100/80 dark:bg-slate-950/70 flex items-start justify-center relative">
              {rendering && (
                <div className="absolute top-3 right-3 bg-white/90 dark:bg-slate-900/90 px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-sm z-10">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  Rendering
                </div>
              )}
              <div ref={canvasHostRef} className="inline-block" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
