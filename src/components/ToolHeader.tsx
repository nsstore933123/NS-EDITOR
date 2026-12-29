import { ArrowLeft } from 'lucide-react';
import { ToolIcon } from './ToolIcon';
import type { ToolDefinition } from '../types';

interface ToolHeaderProps {
  tool: ToolDefinition;
  onBack: () => void;
  actions?: React.ReactNode;
}

export function ToolHeader({ tool, onBack, actions }: ToolHeaderProps) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-6 mb-6 border-b border-slate-200/80 dark:border-slate-800/80">
      <div className="flex items-start gap-3.5 min-w-0">
        <button
          type="button"
          onClick={onBack}
          className="btn-secondary-3d mt-0.5 p-2 rounded-xl shrink-0"
          aria-label="Back to dashboard"
          title="Back to dashboard"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-blue-600 to-blue-700 text-white flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_14px_-4px_rgba(37,99,235,0.45)]">
          <ToolIcon name={tool.iconName} className="w-5 h-5" />
        </div>

        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
            {tool.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {tool.description}
          </p>
        </div>
      </div>

      {actions && <div className="flex items-center gap-2.5 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}
