import { useT } from '@jini-ai/ui';
import { useFileDropTarget } from 'jini-file-drop/browser';
import { Glyph } from '../shared/IconButton.tsx';
import './file-drop.css';

/** Capture native file drops before an editor consumes them. Internal drags can still reach the editor. */
export function useFileDrop(receive: (files: File[]) => void, disabled = false) {
  const drop = useFileDropTarget(receive, { disabled, mode: 'native-files' });
  return {
    over: drop.draggingFiles,
    handlers: {
      'data-file-drag': drop.draggingFiles || undefined,
      onDragEnterCapture: drop.onDragEnter,
      onDragOverCapture: drop.onDragOver,
      onDragLeaveCapture: drop.onDragLeave,
      onDropCapture: drop.onDrop,
    },
  };
}

export function FileDropHint({ label, over, busy }: { label: string; over?: boolean; busy?: boolean }) {
  const t = useT();
  return <p className="difm-file-drop-hint" data-over={over || undefined} role="status">
    <Glyph name="file-upload-line" size={17} />
    {busy ? t('Importing files…') : over ? t('Release to import files') : label}
  </p>;
}
