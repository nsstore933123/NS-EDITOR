export type ToolId =
  | 'dashboard'
  | 'image-to-pdf'
  | 'merge-pdf'
  | 'pdf-to-jpg'
  | 'pdf-to-jpeg'
  | 'pdf-to-png'
  | 'format-converter'
  | 'pixel-editor'
  | 'size-editor'
  | 'compressor'
  | 'crop-editor'
  | 'resize-editor'
  | 'rotate-editor'
  | 'pdf-preview'
  | 'pdf-download-print'
  | 'protect-pdf'
  | 'unlock-pdf';

export type ToolCategory = 'pdf' | 'image';

export type ToolIconName =
  | 'FileImage'
  | 'Files'
  | 'FileOutput'
  | 'Image'
  | 'ImagePlus'
  | 'RefreshCw'
  | 'SlidersHorizontal'
  | 'Ruler'
  | 'Minimize2'
  | 'Crop'
  | 'Maximize2'
  | 'RotateCw'
  | 'Eye'
  | 'Printer'
  | 'Lock'
  | 'Unlock'
  | 'Shield'
  | 'Star'
  | 'Bookmark'
  | 'Zap'
  | 'Heart'
  | 'Folder'
  | 'FileText'
  | 'Scissors'
  | 'Layers'
  | 'Palette'
  | 'Camera'
  | 'Download';

export interface ToolDefinition {
  id: Exclude<ToolId, 'dashboard'>;
  name: string;
  shortName: string;
  description: string;
  category: ToolCategory;
  formats: string;
  keywords: string[];
  iconName: ToolIconName;
}

export type CustomButtonColor =
  | 'blue'
  | 'black'
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'teal'
  | 'slate';

export interface CustomButton {
  id: string;
  name: string;
  subtitle?: string;
  iconName: ToolIconName;
  color: CustomButtonColor;
  targetToolId: Exclude<ToolId, 'dashboard'>;
  createdAt: number;
}

export interface RecentFileEntry {
  id: string;
  fileName: string;
  toolId: Exclude<ToolId, 'dashboard'>;
  toolName: string;
  actionSummary: string;
  originalSize?: number;
  outputSize?: number;
  timestamp: number;
}

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
}

export type SupportedImageFormat = 'jpg' | 'jpeg' | 'png' | 'webp';
