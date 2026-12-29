import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  GripVertical,
  Loader2,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import {
  destroyPdfDocument,
  loadPdfDocument,
  mergePdfBuffers,
  renderPdfPageToCanvas,
} from '../../lib/pdfEngine';
import { downloadBlob, formatBytes } from '../../lib/formatUtils';
import { printPdfBlob } from '../../lib/printHelper';
import type { RecentFileEntry, ToastType } from '../../types';

interface PdfItem {
  id: string;
  file: File;
  buffer: ArrayBuffer;
  pageCount: number;
  thumbs: string[]; // small data URL previews of first up to 6 pages
  expanded: boolean;
}

interface Props {
  onBack: () => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function MergePdfTool({ onBack, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['merge-pdf'];
  const [items, setItems] = useState<PdfItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [merging, setMerging] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [outputName, setOutputName] = useState('ns-editor-merged');

  useEffect(() => {
    return () => {
      // Thumbnails are lightweight data URLs; clear refs on unmount
    };
  }, []);

  const handleAddFiles = async (files: File[]) => {
    setLoading(true);
    const added: PdfItem[] = [];

    for (const file of files) {
      let doc = null;
      try {
        const buffer = await file.arrayBuffer();
        doc = await loadPdfDocument(buffer);
        const pageCount = doc.numPages;
        const previewLimit = Math.min(pageCount, 4);
        const thumbs: string[] = [];

        for (let p = 1; p <= previewLimit; p++) {
          const { canvas } = await renderPdfPageToCanvas(doc, p, { maxWidth: 160 });
          thumbs.push(canvas.toDataURL('image/jpeg', 0.72));
          canvas.width = 0;
          canvas.height = 0;
        }

        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          buffer,
          pageCount,
          thumbs,
          expanded: added.length === 0 && items.length === 0,
        });
      } catch (err) {
        onNotify(
          'error',
          `Could not open "${file.name}"`,
          err instanceof Error ? err.message : 'Encrypted or invalid PDF file.'
        );
      } finally {
        await destroyPdfDocument(doc);
      }
    }

    setLoading(false);
    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
      onNotify('success', `Added ${added.length} PDF file${added.length > 1 ? 's' : ''}`);
    }
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const toggleExpand = (id: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, expanded: !it.expanded } : it)));
  };

  const totalPages = items.reduce((sum, it) => sum + it.pageCount, 0);
  const totalSize = items.reduce((sum, it) => sum + it.file.size, 0);

  const performMerge = async (): Promise<Blob | null> => {
    if (items.length < 2) {
      onNotify('info', 'Add at least 2 PDF files to merge');
      return null;
    }
    setMerging(true);
    try {
      const blob = await mergePdfBuffers(items.map((it) => it.buffer));
      return blob;
    } catch (err) {
      onNotify(
        'error',
        'Merge failed',
        err instanceof Error ? err.message : 'One or more PDFs could not be merged.'
      );
      return null;
    } finally {
      setMerging(false);
    }
  };

  const handleDownload = async () => {
    const blob = await performMerge();
    if (!blob) return;
    const filename = `${(outputName || 'ns-editor-merged').replace(/\.pdf$/i, '')}.pdf`;
    downloadBlob(blob, filename);
    onRecordRecent({
      fileName: filename,
      toolId: 'merge-pdf',
      toolName: tool.name,
      actionSummary: `Merged ${items.length} PDFs · ${totalPages} pages`,
      originalSize: totalSize,
      outputSize: blob.size,
    });
    onNotify('success', 'Merged PDF downloaded', `${filename} (${formatBytes(blob.size)})`);
  };

  const handlePrint = async () => {
    const blob = await performMerge();
    if (!blob) return;
    try {
      await printPdfBlob(blob);
    } catch (err) {
      onNotify('error', 'Print failed', err instanceof Error ? err.message : undefined);
    }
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
              onClick={() => setItems([])}
              className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              Clear All
            </button>
          )
        }
      />

      {items.length === 0 ? (
        <div className="space-y-4">
          <DropZone
            accept=".pdf,application/pdf"
            allowedExtensions={['pdf']}
            multiple
            label="Drop multiple PDF files to merge"
            hint="Upload two or more PDF documents, drag to reorder them, preview pages, and merge into one clean PDF."
            onFiles={handleAddFiles}
            onError={(msg) => onNotify('error', 'Upload rejected', msg)}
          />
          {loading && (
            <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Reading PDF pages...
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between px-1">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {items.length} file{items.length > 1 ? 's' : ''} · {totalPages} total page{totalPages !== 1 ? 's' : ''} · {formatBytes(totalSize)}
              </p>
              <label className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap">
                <Plus className="w-3.5 h-3.5" />
                Add PDFs
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) handleAddFiles(Array.from(e.target.files));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {items.map((item, idx) => (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null) moveItem(dragIdx, idx);
                  setDragIdx(null);
                }}
                className="surface-3d rounded-2xl overflow-hidden"
              >
                <div className="p-4 flex items-center gap-3">
                  <span className="text-slate-400 cursor-grab active:cursor-grabbing shrink-0" title="Drag to reorder">
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0 font-mono text-xs font-bold tabular-nums">
                    {idx + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {item.file.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {item.pageCount} page{item.pageCount !== 1 ? 's' : ''} · {formatBytes(item.file.size)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, idx - 1)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      aria-label="Move PDF up"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, idx + 1)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      aria-label="Move PDF down"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleExpand(item.id)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      aria-label="Toggle page preview"
                    >
                      {item.expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      aria-label="Remove PDF"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {item.expanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/40">
                    <div className="flex flex-wrap gap-3">
                      {item.thumbs.map((thumb, pIdx) => (
                        <div key={pIdx} className="text-center">
                          <div className="w-24 aspect-[3/4] rounded-lg overflow-hidden bg-white border border-slate-200 dark:border-slate-700 shadow-sm">
                            <img src={thumb} alt={`Page ${pIdx + 1}`} className="w-full h-full object-contain" />
                          </div>
                          <span className="mt-1 block text-[11px] font-mono tabular-nums text-slate-500">
                            p.{pIdx + 1}
                          </span>
                        </div>
                      ))}
                      {item.pageCount > item.thumbs.length && (
                        <div className="w-24 aspect-[3/4] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400">
                          <FileText className="w-5 h-5 mb-1 opacity-60" />
                          <span className="text-xs font-mono tabular-nums">
                            +{item.pageCount - item.thumbs.length} more
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                Loading additional PDF files...
              </div>
            )}
          </div>

          <div className="lg:col-span-4">
            <div className="surface-3d rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Merge Summary
              </h2>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                <div className="py-2 flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Files queued</span>
                  <span className="font-mono tabular-nums font-semibold">{items.length}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Combined pages</span>
                  <span className="font-mono tabular-nums font-semibold">{totalPages}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Input size</span>
                  <span className="font-mono tabular-nums font-semibold">{formatBytes(totalSize)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Output File Name
                </label>
                <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                  <input
                    type="text"
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 text-sm bg-transparent focus:outline-none"
                  />
                  <span className="px-3 text-xs font-mono text-slate-400 bg-slate-50 dark:bg-slate-800/60 py-2 border-l border-slate-200 dark:border-slate-700">
                    .pdf
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={merging || items.length < 2}
                onClick={handleDownload}
                className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
              >
                {merging ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {merging ? 'Merging PDFs...' : 'Merge & Download PDF'}
              </button>

              <button
                type="button"
                disabled={merging || items.length < 2}
                onClick={handlePrint}
                className="btn-secondary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
              >
                <Printer className="w-4 h-4" />
                Merge & Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
