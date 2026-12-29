import { useMemo, useState } from 'react';
import { ArrowRight, Clock, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { TOOL_MAP, TOOLS } from '../data/tools';
import { ToolIcon } from './ToolIcon';
import { CUSTOM_BUTTON_COLOR_MAP } from './CustomButtonModal';
import { formatBytes, formatRelativeTime } from '../lib/formatUtils';
import type { CustomButton, RecentFileEntry, ToolCategory, ToolId } from '../types';

const HERO_IMAGE = '/src/assets/images/ns_editor_hero_studio_1798557902243.jpg';

interface DashboardProps {
  onSelectTool: (id: ToolId) => void;
  recentFiles: RecentFileEntry[];
  onClearRecent: () => void;
  globalQuery: string;
  onGlobalQueryChange: (q: string) => void;
  customButtons: CustomButton[];
  onAddCustomButton: () => void;
  onEditCustomButton: (btn: CustomButton) => void;
  onDeleteCustomButton: (id: string) => void;
}

export function Dashboard({
  onSelectTool,
  recentFiles,
  onClearRecent,
  globalQuery,
  onGlobalQueryChange,
  customButtons,
  onAddCustomButton,
  onEditCustomButton,
  onDeleteCustomButton,
}: DashboardProps) {
  const [filter, setFilter] = useState<'all' | ToolCategory>('all');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const filteredTools = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    return TOOLS.filter((tool) => {
      if (filter !== 'all' && tool.category !== filter) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.formats.toLowerCase().includes(q) ||
        tool.keywords.some((k) => k.includes(q))
      );
    });
  }, [filter, globalQuery]);

  return (
    <div className="space-y-8">
      {/* Studio Hero Banner */}
      <section className="surface-3d rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-center">
          <p className="text-xs font-semibold tracking-wider text-blue-700 dark:text-blue-400">
            All-in-One Image &amp; PDF Editor
          </p>
          <h1
            className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Precision editing for images and PDFs, right in your browser.
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
            Convert, merge, protect, unlock, preview, print, compress, resize, crop, and adjust files locally on your device. No account required and zero uploads to external servers.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectTool('image-to-pdf')}
              className="btn-primary-3d inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap"
            >
              Start Image to PDF
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectTool('protect-pdf')}
              className="btn-dark-3d inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap"
            >
              Protect PDF
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-gradient-to-br from-slate-100 via-blue-50 to-slate-200 dark:from-slate-900 dark:via-blue-950/50 dark:to-slate-950 overflow-hidden">
          {!heroImgFailed ? (
            <img
              src={HERO_IMAGE}
              alt="NS EDITOR layered glass document and color calibration studio composition"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center p-8">
              <div className="w-40 h-48 rounded-2xl bg-gradient-to-br from-blue-600 to-slate-900 shadow-2xl transform rotate-[-6deg] border border-white/20" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-white/30 via-transparent to-transparent dark:from-[#0f1625]/70 dark:via-transparent dark:to-transparent pointer-events-none" />
        </div>
      </section>

      {/* Custom Tool Buttons */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Custom Tool Buttons
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pin your own shortcuts with custom names, icons, colors, and destinations.
            </p>
          </div>
          <button
            type="button"
            onClick={onAddCustomButton}
            className="btn-primary-3d inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add New Button
          </button>
        </div>

        {customButtons.length === 0 ? (
          <div className="surface-3d rounded-2xl px-5 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No custom buttons yet. Create a shortcut button to jump straight to any tool page.
            </p>
            <button
              type="button"
              onClick={onAddCustomButton}
              className="btn-secondary-3d inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Button
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {customButtons.map((btn) => {
              const colorMeta = CUSTOM_BUTTON_COLOR_MAP[btn.color] ?? CUSTOM_BUTTON_COLOR_MAP.blue;
              const target = TOOL_MAP[btn.targetToolId];
              return (
                <div
                  key={btn.id}
                  onClick={() => onSelectTool(btn.targetToolId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTool(btn.targetToolId);
                    }
                  }}
                  className="surface-3d surface-3d-hover group rounded-2xl p-4 flex items-center gap-3.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${colorMeta.iconBg}`}
                  >
                    <ToolIcon name={btn.iconName} className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                      {btn.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {btn.subtitle || target?.name || 'Open tool'}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditCustomButton(btn);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                      aria-label={`Edit ${btn.name}`}
                      title="Edit button"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomButton(btn.id);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                      aria-label={`Delete ${btn.name}`}
                      title="Delete button"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tool Filter + Search Bar */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 w-fit">
            {(
              [
                ['all', `All Tools (${TOOLS.length})`],
                ['pdf', `PDF Suite (${TOOLS.filter((t) => t.category === 'pdf').length})`],
                ['image', `Image Suite (${TOOLS.filter((t) => t.category === 'image').length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  filter === key
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={globalQuery}
              onChange={(e) => onGlobalQueryChange(e.target.value)}
              placeholder="Search tools (e.g. passport, zip, merge)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-8 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {globalQuery && (
              <button
                type="button"
                onClick={() => onGlobalQueryChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Tool Cards Grid */}
        {filteredTools.length === 0 ? (
          <div className="surface-3d rounded-2xl p-10 text-center">
            <p className="font-display font-semibold text-slate-900 dark:text-white">
              No tools match &ldquo;{globalQuery}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => {
                onGlobalQueryChange('');
                setFilter('all');
              }}
              className="btn-secondary-3d mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Show All {TOOLS.length} Tools
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredTools.map((tool) => {
              const isPdf = tool.category === 'pdf';
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onSelectTool(tool.id)}
                  className="surface-3d surface-3d-hover text-left rounded-2xl p-5 flex flex-col h-full group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <div className="flex items-start justify-between gap-3 mb-3.5">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                        isPdf
                          ? 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_14px_-4px_rgba(37,99,235,0.45)]'
                          : 'bg-gradient-to-b from-slate-800 to-slate-950 dark:from-slate-100 dark:to-slate-300 text-white dark:text-slate-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_14px_-4px_rgba(15,23,42,0.35)]'
                      }`}
                    >
                      <ToolIcon name={tool.iconName} className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all mt-1" />
                  </div>

                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white tracking-tight">
                    {tool.name}
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed flex-1">
                    {tool.description}
                  </p>
                  <p className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {tool.formats}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Files Section */}
      <section className="surface-3d rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent Activity
            </h2>
          </div>
          {recentFiles.length > 0 && (
            <button
              type="button"
              onClick={onClearRecent}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear History
            </button>
          )}
        </div>

        {recentFiles.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Files you edit, convert, merge, or compress will be listed here on this browser.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5 font-semibold">File</th>
                  <th className="py-2.5 px-4 font-semibold">Tool</th>
                  <th className="py-2.5 px-4 font-semibold">Details</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Output Size</th>
                  <th className="py-2.5 px-5 font-semibold text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {recentFiles.map((entry) => (
                  <tr
                    key={entry.id}
                    onClick={() => onSelectTool(entry.toolId)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100 max-w-[220px] truncate">
                      {entry.fileName}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {entry.toolName}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono tabular-nums">
                      {entry.actionSummary}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {entry.outputSize ? formatBytes(entry.outputSize) : '—'}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatRelativeTime(entry.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
