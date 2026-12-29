import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Printer, RotateCcw, RotateCw } from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import {
  destroyPdfDocument,
  exportModifiedPdf,
  loadPdfDocument,
  renderPdfPageToCanvas,
  type PdfDocHandle,
} from '../../lib/pdfEngine';
import { downloadBlob, formatBytes, parsePageRange, stripExtension } from '../../lib/formatUtils';
import { printPdfBlob } from '../../lib/printHelper';
import type { RecentFileEntry, ToastType } from '../../types';

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function PdfDownloadPrintTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['pdf-download-print'];
  const docRef = useRef<PdfDocHandle | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [rotations, setRotations] = useState<Record<number, number>>({});
  const [pageRange, setPageRange] = useState('');
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);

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
    setLoading(true);
    setThumbs([]);
    setRotations({});
    try {
      const buf = await picked.arrayBuffer();
      const doc = await loadPdfDocument(buf);
      docRef.current = doc;
      setFile(picked);
      setBuffer(buf);
      setPageRange(`1-${doc.numPages}`);

      const list: string[] = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const { canvas } = await renderPdfPageToCanvas(doc, p, { maxWidth: 200 });
        list.push(canvas.toDataURL('image/jpeg', 0.74));
        canvas.width = 0;
        canvas.height = 0;
      }
      setThumbs(list);
    } catch (err) {
      onNotify('error', 'Could not open PDF', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const rotatePage = (pageNum: number, delta: number) => {
    setRotations((prev) => ({
      ...prev,
      [pageNum]: ((prev[pageNum] ?? 0) + delta + 3600) % 360,
    }));
  };

  const rotateAll = (delta: number) => {
    const next: Record<number, number> = {};
    for (let p = 1; p <= thumbs.length; p++) {
      next[p] = ((rotations[p] ?? 0) + delta + 3600) % 360;
    }
    setRotations(next);
  };

  const selectedNumbers = parsePageRange(pageRange, thumbs.length);

  const buildOutput = async (): Promise<Blob | null> => {
    if (!buffer) return null;
    if (selectedNumbers.length === 0) {
      onNotify('error', 'Invalid page range', `Enter numbers between 1 and ${thumbs.length}.`);
      return null;
    }
    setWorking(true);
    try {
      return await exportModifiedPdf(buffer, selectedNumbers, rotations);
    } catch (err) {
      onNotify('error', 'PDF export failed', err instanceof Error ? err.message : undefined);
      return null;
    } finally {
      setWorking(false);
    }
  };

  const handleDownload = async () => {
    if (!file) return;
    const blob = await buildOutput();
    if (!blob) return;
    const outName = `${stripExtension(file.name)}-ready.pdf`;
    downloadBlob(blob, outName);
    onRecordRecent({
      fileName: outName,
      toolId: 'pdf-download-print',
      toolName: tool.name,
      actionSummary: `${selectedNumbers.length} of ${thumbs.length} pages`,
      originalSize: file.size,
      outputSize: blob.size,
    });
    onNotify('success', 'PDF downloaded', `${outName} (${formatBytes(blob.size)})`);
  };

  const handlePrint = async () => {
    const blob = await buildOutput();
    if (!blob) return;
    try {
      await printPdfBlob(blob);
      onNotify('info', 'Print dialog opened');
    } catch (err) {
      onNotify('error', 'Print failed', err instanceof Error ? err.message : undefined);
    }
  };

  const resetAll = async () => {
    await destroyPdfDocument(docRef.current);
    docRef.current = null;
    setFile(null);
    setBuffer(null);
    setThumbs([]);
    setRotations({});
    setPageRange('');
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
              onClick={resetAll}
              className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold"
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
            label="Drop a PDF to download or print"
            hint="Rotate pages permanently, filter custom page ranges (e.g. 1-3, 5), download a clean copy, or print directly."
            onFiles={handleFiles}
            onError={(msg) => onNotify('error', 'Upload rejected', msg)}
          />
          {loading && (
            <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Preparing PDF pages...
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {file.name} · {thumbs.length} page{thumbs.length !== 1 ? 's' : ''}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => rotateAll(-90)}
                  className="btn-secondary-3d inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Rotate All Left
                </button>
                <button
                  type="button"
                  onClick={() => rotateAll(90)}
                  className="btn-secondary-3d inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate All Right
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {thumbs.map((url, idx) => {
                const pNum = idx + 1;
                const included = selectedNumbers.includes(pNum);
                const rot = rotations[pNum] ?? 0;

                return (
                  <div
                    key={pNum}
                    className={`rounded-xl border p-2.5 transition-all ${
                      included
                        ? 'border-blue-500/80 bg-white dark:bg-slate-900'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 opacity-50'
                    }`}
                  >
                    <div className="relative aspect-[3/4] rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-2">
                      <img
                        src={url}
                        alt={`Page ${pNum}`}
                        className="max-w-full max-h-full object-contain transition-transform duration-200"
                        style={{ transform: `rotate(${rot}deg)` }}
                      />
                      <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[11px] font-mono tabular-nums">
                        p.{pNum}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => rotatePage(pNum, -90)}
                        className="btn-secondary-3d flex-1 py-1.5 rounded-lg flex items-center justify-center"
                        aria-label={`Rotate page ${pNum} left`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => rotatePage(pNum, 90)}
                        className="btn-secondary-3d flex-1 py-1.5 rounded-lg flex items-center justify-center"
                        aria-label={`Rotate page ${pNum} right`}
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="surface-3d rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Download &amp; Print Options
              </h2>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Page Range
                </label>
                <input
                  type="text"
                  value={pageRange}
                  onChange={(e) => setPageRange(e.target.value)}
                  placeholder={`e.g. 1-${thumbs.length}`}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Selected: <span className="font-mono font-semibold">{selectedNumbers.length}</span> of{' '}
                  {thumbs.length} page{thumbs.length !== 1 ? 's' : ''}. Use commas and hyphens (e.g. 1-3, 5).
                </p>
              </div>

              <button
                type="button"
                disabled={working || selectedNumbers.length === 0}
                onClick={handlePrint}
                className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
              >
                {working ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                Print Selected Pages
              </button>

              <button
                type="button"
                disabled={working || selectedNumbers.length === 0}
                onClick={handleDownload}
                className="btn-dark-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                <Download className="w-4 h-4" />
                Download PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
