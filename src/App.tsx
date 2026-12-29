/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { LayoutGrid, Menu, Moon, Search, Sun, X } from 'lucide-react';
import { NsLogoMark } from './components/Logo';
import { ToolIcon } from './components/ToolIcon';
import { ToastContainer } from './components/ToastContainer';
import { Dashboard } from './components/Dashboard';
import { ImageToPdfTool } from './components/tools/ImageToPdfTool';
import { MergePdfTool } from './components/tools/MergePdfTool';
import { PdfToImageTool } from './components/tools/PdfToImageTool';
import { PdfPreviewTool } from './components/tools/PdfPreviewTool';
import { PdfDownloadPrintTool } from './components/tools/PdfDownloadPrintTool';
import { ProtectPdfTool } from './components/tools/ProtectPdfTool';
import { UnlockPdfTool } from './components/tools/UnlockPdfTool';
import { FormatConverterTool } from './components/tools/FormatConverterTool';
import { PixelEditorTool } from './components/tools/PixelEditorTool';
import { SizeEditorTool } from './components/tools/SizeEditorTool';
import { CompressorTool } from './components/tools/CompressorTool';
import { CropEditorTool } from './components/tools/CropEditorTool';
import { ResizeEditorTool } from './components/tools/ResizeEditorTool';
import { RotateEditorTool } from './components/tools/RotateEditorTool';
import { CustomButtonModal } from './components/CustomButtonModal';
import { TOOL_MAP, TOOLS } from './data/tools';
import type { CustomButton, RecentFileEntry, ToastMessage, ToastType, ToolId } from './types';

const RECENT_STORAGE_KEY = 'ns-editor-recent-files-v1';
const THEME_STORAGE_KEY = 'ns-editor-theme-v1';
const CUSTOM_BUTTONS_STORAGE_KEY = 'ns-editor-custom-buttons-v1';

export default function App() {
  const [activeTool, setActiveTool] = useState<ToolId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // ignore storage errors
    }
    return false;
  });

  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
    } catch {
      return [];
    }
  });

  const [customButtons, setCustomButtons] = useState<CustomButton[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_BUTTONS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [buttonModalOpen, setButtonModalOpen] = useState(false);
  const [editingButton, setEditingButton] = useState<CustomButton | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const notify = useCallback((type: ToastType, title: string, description?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const recordRecent = useCallback((entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => {
    const full: RecentFileEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
    };
    setRecentFiles((prev) => {
      const next = [full, ...prev].slice(0, 15);
      try {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const clearRecent = useCallback(() => {
    setRecentFiles([]);
    try {
      localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // ignore
    }
    notify('info', 'Recent activity cleared');
  }, [notify]);

  const persistCustomButtons = useCallback((next: CustomButton[]) => {
    setCustomButtons(next);
    try {
      localStorage.setItem(CUSTOM_BUTTONS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleSaveCustomButton = useCallback(
    (data: Omit<CustomButton, 'id' | 'createdAt'>, existingId?: string) => {
      if (existingId) {
        const next = customButtons.map((b) =>
          b.id === existingId ? { ...b, ...data } : b
        );
        persistCustomButtons(next);
        notify('success', 'Button updated', data.name);
      } else {
        const created: CustomButton = {
          ...data,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: Date.now(),
        };
        persistCustomButtons([...customButtons, created]);
        notify('success', 'Custom button added', data.name);
      }
    },
    [customButtons, persistCustomButtons, notify]
  );

  const handleDeleteCustomButton = useCallback(
    (id: string) => {
      const target = customButtons.find((b) => b.id === id);
      persistCustomButtons(customButtons.filter((b) => b.id !== id));
      notify('info', 'Custom button deleted', target?.name);
    },
    [customButtons, persistCustomButtons, notify]
  );

  const selectTool = (id: ToolId) => {
    setActiveTool(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pdfTools = TOOLS.filter(
    (t) =>
      t.category === 'pdf' &&
      (!sidebarQuery.trim() ||
        t.name.toLowerCase().includes(sidebarQuery.toLowerCase()) ||
        t.keywords.some((k) => k.includes(sidebarQuery.toLowerCase())))
  );

  const imageTools = TOOLS.filter(
    (t) =>
      t.category === 'image' &&
      (!sidebarQuery.trim() ||
        t.name.toLowerCase().includes(sidebarQuery.toLowerCase()) ||
        t.keywords.some((k) => k.includes(sidebarQuery.toLowerCase())))
  );

  const activeToolDef = activeTool === 'dashboard' ? null : TOOL_MAP[activeTool];

  const renderActiveWorkspace = () => {
    switch (activeTool) {
      case 'image-to-pdf':
        return <ImageToPdfTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      case 'merge-pdf':
        return <MergePdfTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      case 'pdf-to-jpg':
        return (
          <PdfToImageTool
            key="pdf-to-jpg"
            format="jpg"
            toolId="pdf-to-jpg"
            onBack={() => selectTool('dashboard')}
            onNotify={notify}
            onRecordRecent={recordRecent}
          />
        );
      case 'pdf-to-jpeg':
        return (
          <PdfToImageTool
            key="pdf-to-jpeg"
            format="jpeg"
            toolId="pdf-to-jpeg"
            onBack={() => selectTool('dashboard')}
            onNotify={notify}
            onRecordRecent={recordRecent}
          />
        );
      case 'pdf-to-png':
        return (
          <PdfToImageTool
            key="pdf-to-png"
            format="png"
            toolId="pdf-to-png"
            onBack={() => selectTool('dashboard')}
            onNotify={notify}
            onRecordRecent={recordRecent}
          />
        );
      case 'pdf-preview':
        return <PdfPreviewTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      case 'pdf-download-print':
        return (
          <PdfDownloadPrintTool
            onBack={() => selectTool('dashboard')}
            onNotify={notify}
            onRecordRecent={recordRecent}
          />
        );
      case 'protect-pdf':
        return (
          <ProtectPdfTool
            onBack={() => selectTool('dashboard')}
            onNavigate={selectTool}
            onNotify={notify}
            onRecordRecent={recordRecent}
          />
        );
      case 'unlock-pdf':
        return (
          <UnlockPdfTool
            onBack={() => selectTool('dashboard')}
            onNavigate={selectTool}
            onNotify={notify}
            onRecordRecent={recordRecent}
          />
        );
      case 'format-converter':
        return (
          <FormatConverterTool
            onBack={() => selectTool('dashboard')}
            onNotify={notify}
            onRecordRecent={recordRecent}
          />
        );
      case 'pixel-editor':
        return <PixelEditorTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      case 'size-editor':
        return <SizeEditorTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      case 'compressor':
        return <CompressorTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      case 'crop-editor':
        return <CropEditorTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      case 'resize-editor':
        return <ResizeEditorTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      case 'rotate-editor':
        return <RotateEditorTool onBack={() => selectTool('dashboard')} onNotify={notify} onRecordRecent={recordRecent} />;
      default:
        return (
          <Dashboard
            onSelectTool={selectTool}
            recentFiles={recentFiles}
            onClearRecent={clearRecent}
            globalQuery={globalQuery}
            onGlobalQueryChange={setGlobalQuery}
            customButtons={customButtons}
            onAddCustomButton={() => {
              setEditingButton(null);
              setButtonModalOpen(true);
            }}
            onEditCustomButton={(btn) => {
              setEditingButton(btn);
              setButtonModalOpen(true);
            }}
            onDeleteCustomButton={handleDeleteCustomButton}
          />
        );
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Logo Block */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => selectTool('dashboard')}
          className="flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
        >
          <NsLogoMark className="w-9 h-9 shrink-0 shadow-md shadow-blue-900/20 rounded-[10px]" />
          <div>
            <span className="block font-display text-base font-bold tracking-tight text-slate-900 dark:text-white leading-tight whitespace-nowrap">
              NS EDITOR
            </span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-tight whitespace-nowrap">
              Image &amp; PDF Suite
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Quick filter in sidebar */}
      <div className="px-4 pb-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={sidebarQuery}
            onChange={(e) => setSidebarQuery(e.target.value)}
            placeholder="Find tool..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Tool Nav Links */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
        <div>
          <button
            type="button"
            onClick={() => selectTool('dashboard')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
              activeTool === 'dashboard'
                ? 'bg-blue-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_12px_-3px_rgba(37,99,235,0.5)]'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
            }`}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            All Tools Dashboard
          </button>
        </div>

        {pdfTools.length > 0 && (
          <div>
            <p className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 dark:text-slate-500">
              PDF Tools
            </p>
            <div className="space-y-0.5">
              {pdfTools.map((tool) => {
                const active = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => selectTool(tool.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-all text-left whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ToolIcon name={tool.iconName} className="w-4 h-4 shrink-0 opacity-85" />
                    <span className="truncate">{tool.shortName}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {imageTools.length > 0 && (
          <div>
            <p className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 dark:text-slate-500">
              Image Tools
            </p>
            <div className="space-y-0.5">
              {imageTools.map((tool) => {
                const active = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => selectTool(tool.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-all text-left whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ToolIcon name={tool.iconName} className="w-4 h-4 shrink-0 opacity-85" />
                    <span className="truncate">{tool.shortName}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Bottom local-only privacy note */}
      <div className="px-4 py-3.5 border-t border-slate-200/70 dark:border-slate-800/70">
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          All editing runs locally in your browser for privacy and speed.
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f6fa] text-[#0b1220] dark:bg-[#090d16] dark:text-[#f8fafc] transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[256px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white/95 dark:bg-[#0d1322]/95 border-r border-slate-200/80 dark:border-slate-800/80 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[272px] max-w-[85vw] h-full bg-white dark:bg-[#0d1322] border-r border-slate-200 dark:border-slate-800 shadow-2xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (compact, single-row, <=15% mobile height) */}
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 bg-white/85 dark:bg-[#090d16]/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0 text-sm">
              <button
                type="button"
                onClick={() => selectTool('dashboard')}
                className="font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                NS EDITOR
              </button>
              {activeToolDef && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">/</span>
                  <span className="text-slate-600 dark:text-slate-300 font-medium truncate">
                    {activeToolDef.name}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-blue-700" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        {/* Active Tool / Dashboard Canvas */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {renderActiveWorkspace()}
        </main>

        {/* Clean Footer */}
        <footer className="mt-auto border-t border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-[#0d1322]/50">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2.5">
              <NsLogoMark className="w-5 h-5 rounded-md" />
              <span className="font-display font-semibold text-slate-800 dark:text-slate-200">
                NS EDITOR
              </span>
              <span aria-hidden="true">·</span>
              <span>All-in-One Image &amp; PDF Editor</span>
            </div>
            <p>100% browser-based processing · Compatible with Chrome &amp; Windows 10</p>
          </div>
        </footer>
      </div>

      <CustomButtonModal
        open={buttonModalOpen}
        editing={editingButton}
        onClose={() => {
          setButtonModalOpen(false);
          setEditingButton(null);
        }}
        onSave={handleSaveCustomButton}
        onDelete={handleDeleteCustomButton}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
