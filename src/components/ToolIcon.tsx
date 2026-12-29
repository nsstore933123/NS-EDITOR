import {
  FileImage,
  Files,
  FileOutput,
  Image as ImageIcon,
  ImagePlus,
  RefreshCw,
  SlidersHorizontal,
  Ruler,
  Minimize2,
  Crop,
  Maximize2,
  RotateCw,
  Eye,
  Printer,
  Lock,
  Unlock,
  Shield,
  Star,
  Bookmark,
  Zap,
  Heart,
  Folder,
  FileText,
  Scissors,
  Layers,
  Palette,
  Camera,
  Download,
} from 'lucide-react';
import type { ToolIconName } from '../types';

const ICONS: Record<ToolIconName, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>> = {
  FileImage,
  Files,
  FileOutput,
  Image: ImageIcon,
  ImagePlus,
  RefreshCw,
  SlidersHorizontal,
  Ruler,
  Minimize2,
  Crop,
  Maximize2,
  RotateCw,
  Eye,
  Printer,
  Lock,
  Unlock,
  Shield,
  Star,
  Bookmark,
  Zap,
  Heart,
  Folder,
  FileText,
  Scissors,
  Layers,
  Palette,
  Camera,
  Download,
};

export function ToolIcon({
  name,
  className = 'w-5 h-5',
}: {
  name: ToolIconName;
  className?: string;
}) {
  const Icon = ICONS[name] ?? FileText;
  return <Icon className={className} aria-hidden={true} />;
}
