import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';
import { formatBytes, MAX_FILE_SIZE_BYTES } from '../lib/formatUtils';

interface DropZoneProps {
  accept: string;
  multiple?: boolean;
  label: string;
  hint: string;
  onFiles: (files: File[]) => void;
  onError?: (message: string) => void;
  compact?: boolean;
  allowedExtensions: string[]; // lowercase without dot e.g. ['pdf'] or ['jpg','jpeg','png','webp']
}

export function DropZone({
  accept,
  multiple = false,
  label,
  hint,
  onFiles,
  onError,
  compact = false,
  allowedExtensions,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const processFileList = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const valid: File[] = [];
    const rejected: string[] = [];

    const incoming = multiple ? Array.from(list) : [list[0]];

    for (const file of incoming) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const mimeOk =
        (allowedExtensions.includes('pdf') && file.type === 'application/pdf') ||
        (allowedExtensions.includes('jpg') && file.type === 'image/jpeg') ||
        (allowedExtensions.includes('png') && file.type === 'image/png') ||
        (allowedExtensions.includes('webp') && file.type === 'image/webp');

      if (!allowedExtensions.includes(ext) && !mimeOk) {
        rejected.push(`"${file.name}" has an unsupported format.`);
        continue;
      }

      if (file.size === 0) {
        rejected.push(`"${file.name}" is empty.`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        rejected.push(`"${file.name}" (${formatBytes(file.size)}) exceeds the 100 MB limit.`);
        continue;
      }

      valid.push(file);
    }

    if (rejected.length > 0 && onError) {
      onError(rejected[0]);
    }
    if (valid.length > 0) {
      onFiles(valid);
    }
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        processFileList(e.dataTransfer.files);
      }}
      className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        compact ? 'px-5 py-7' : 'px-6 py-12 sm:py-16'
      } ${
        dragging
          ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/40 scale-[1.005]'
          : 'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 hover:border-blue-500/70 hover:bg-blue-50/30 dark:hover:bg-blue-950/20'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => processFileList(e.target.files)}
      />

      <div
        className={`flex items-center justify-center rounded-2xl mb-4 transition-transform duration-200 ${
          compact ? 'w-12 h-12' : 'w-16 h-16'
        } ${
          dragging
            ? 'scale-110 bg-blue-600 text-white shadow-lg shadow-blue-600/30'
            : 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_20px_-6px_rgba(37,99,235,0.48)] group-hover:-translate-y-0.5'
        }`}
      >
        <UploadCloud className={compact ? 'w-6 h-6' : 'w-8 h-8'} aria-hidden="true" />
      </div>

      <p className={`font-display font-semibold text-slate-900 dark:text-slate-100 ${compact ? 'text-base' : 'text-lg'}`}>
        {dragging ? 'Drop files to load' : label}
      </p>
      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md">{hint}</p>

      <div className="mt-5">
        <span className="btn-secondary-3d inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap">
          {multiple ? 'Choose Files' : 'Choose File'}
        </span>
      </div>

      <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">
        Processed locally in your browser · Files never leave your device
      </p>
    </div>
  );
}
