import { useEffect, useState } from 'react';
import { ArrowRight, Trash2, X } from 'lucide-react';
import { TOOLS } from '../data/tools';
import { ToolIcon } from './ToolIcon';
import type { CustomButton, CustomButtonColor, ToolIconName, ToolId } from '../types';

export const CUSTOM_BUTTON_COLORS: Array<{
  key: CustomButtonColor;
  label: string;
  swatch: string;
  iconBg: string;
}> = [
  {
    key: 'blue',
    label: 'Cobalt Blue',
    swatch: 'bg-blue-600',
    iconBg: 'bg-gradient-to-b from-blue-500 to-blue-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_14px_-4px_rgba(37,99,235,0.45)]',
  },
  {
    key: 'black',
    label: 'Obsidian',
    swatch: 'bg-slate-900 dark:bg-slate-200',
    iconBg: 'bg-gradient-to-b from-slate-800 to-slate-950 dark:from-slate-100 dark:to-slate-300 text-white dark:text-slate-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_6px_14px_-4px_rgba(15,23,42,0.38)]',
  },
  {
    key: 'indigo',
    label: 'Indigo',
    swatch: 'bg-indigo-600',
    iconBg: 'bg-gradient-to-b from-indigo-500 to-indigo-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_14px_-4px_rgba(79,70,229,0.45)]',
  },
  {
    key: 'teal',
    label: 'Teal',
    swatch: 'bg-teal-600',
    iconBg: 'bg-gradient-to-b from-teal-500 to-teal-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_14px_-4px_rgba(13,148,136,0.45)]',
  },
  {
    key: 'emerald',
    label: 'Emerald',
    swatch: 'bg-emerald-600',
    iconBg: 'bg-gradient-to-b from-emerald-500 to-emerald-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_14px_-4px_rgba(5,150,105,0.45)]',
  },
  {
    key: 'amber',
    label: 'Amber',
    swatch: 'bg-amber-500',
    iconBg: 'bg-gradient-to-b from-amber-500 to-amber-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_6px_14px_-4px_rgba(217,119,6,0.45)]',
  },
  {
    key: 'rose',
    label: 'Rose',
    swatch: 'bg-rose-600',
    iconBg: 'bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_14px_-4px_rgba(225,29,72,0.45)]',
  },
  {
    key: 'slate',
    label: 'Slate',
    swatch: 'bg-slate-500',
    iconBg: 'bg-gradient-to-b from-slate-500 to-slate-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_14px_-4px_rgba(71,85,105,0.45)]',
  },
];

export const CUSTOM_BUTTON_COLOR_MAP = Object.fromEntries(
  CUSTOM_BUTTON_COLORS.map((c) => [c.key, c])
) as Record<CustomButtonColor, (typeof CUSTOM_BUTTON_COLORS)[number]>;

const ICON_CHOICES: ToolIconName[] = [
  'FileImage',
  'Files',
  'Lock',
  'Unlock',
  'Shield',
  'Star',
  'Bookmark',
  'Zap',
  'Scissors',
  'Crop',
  'SlidersHorizontal',
  'Minimize2',
  'Printer',
  'Palette',
  'Camera',
  'Folder',
];

interface CustomButtonModalProps {
  open: boolean;
  editing: CustomButton | null;
  onClose: () => void;
  onSave: (data: Omit<CustomButton, 'id' | 'createdAt'>, existingId?: string) => void;
  onDelete?: (id: string) => void;
}

export function CustomButtonModal({
  open,
  editing,
  onClose,
  onSave,
  onDelete,
}: CustomButtonModalProps) {
  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [iconName, setIconName] = useState<ToolIconName>('Star');
  const [color, setColor] = useState<CustomButtonColor>('blue');
  const [targetToolId, setTargetToolId] = useState<Exclude<ToolId, 'dashboard'>>('image-to-pdf');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setSubtitle(editing.subtitle ?? '');
      setIconName(editing.iconName);
      setColor(editing.color);
      setTargetToolId(editing.targetToolId);
    } else {
      setName('');
      setSubtitle('');
      setIconName('Star');
      setColor('blue');
      setTargetToolId('image-to-pdf');
    }
    setError(null);
  }, [open, editing]);

  if (!open) return null;

  const targetTool = TOOLS.find((t) => t.id === targetToolId);
  const colorMeta = CUSTOM_BUTTON_COLOR_MAP[color];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a button name.');
      return;
    }
    onSave(
      {
        name: trimmed.slice(0, 32),
        subtitle: subtitle.trim().slice(0, 60) || undefined,
        iconName,
        color,
        targetToolId,
      },
      editing?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-btn-modal-title"
      onClick={onClose}
    >
      <div
        className="surface-3d rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2 id="custom-btn-modal-title" className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {editing ? 'Edit Custom Button' : 'Add Custom Tool Button'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Live Preview */}
          <div>
            <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
              Live Preview
            </span>
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 flex items-center gap-3.5">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${colorMeta.iconBg}`}>
                <ToolIcon name={iconName} className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                  {name.trim() || 'My Quick Action'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {subtitle.trim() || `Opens ${targetTool?.name ?? 'tool'}`}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cb-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Button Name *
              </label>
              <input
                id="cb-name"
                type="text"
                maxLength={32}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Lock Invoice PDF"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
            </div>

            <div>
              <label htmlFor="cb-target" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Destination Tool
              </label>
              <select
                id="cb-target"
                value={targetToolId}
                onChange={(e) => setTargetToolId(e.target.value as Exclude<ToolId, 'dashboard'>)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {TOOLS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="cb-subtitle" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Short Note (Optional)
            </label>
            <input
              id="cb-subtitle"
              type="text"
              maxLength={60}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="e.g. Quick shortcut for office receipts"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Choose Icon
            </span>
            <div className="grid grid-cols-8 gap-1.5">
              {ICON_CHOICES.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIconName(ic)}
                  className={`aspect-square rounded-xl border flex items-center justify-center transition-all ${
                    iconName === ic
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:border-blue-400'
                  }`}
                  aria-label={`Select icon ${ic}`}
                >
                  <ToolIcon name={ic} className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Choose Color
            </span>
            <div className="flex flex-wrap gap-2">
              {CUSTOM_BUTTON_COLORS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setColor(c.key)}
                  title={c.label}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border-2 transition-transform ${
                    color === c.key ? 'border-blue-600 dark:border-white scale-110' : 'border-transparent'
                  }`}
                  aria-label={`Select color ${c.label}`}
                >
                  <span className={`w-6 h-6 rounded-lg ${c.swatch}`} />
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between gap-3">
            {editing && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editing.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5">
              <button type="button" onClick={onClose} className="btn-secondary-3d rounded-xl px-4 py-2.5 text-sm font-semibold">
                Cancel
              </button>
              <button type="submit" className="btn-primary-3d rounded-xl px-5 py-2.5 text-sm font-semibold">
                {editing ? 'Save Changes' : 'Create Button'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
