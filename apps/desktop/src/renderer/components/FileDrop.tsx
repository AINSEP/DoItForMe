import { useT } from '@jini-ai/ui';
import { useState, type DragEvent } from 'react';
import { Glyph } from '../shared/IconButton.tsx';
import './file-drop.css';

/** Capture native file drops before an editor consumes them. Internal drags can still reach the editor. */
export function useFileDrop(receive: (files: File[]) => void, disabled = false) {
  const [over, setOver] = useState(false);
  const accepts = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  return {
    over,
    handlers: {
      'data-file-drag': over || undefined,
      onDragOverCapture: (event: DragEvent) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
        if (!disabled) setOver(true);
      },
      onDragLeaveCapture: (event: DragEvent) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false);
      },
      onDropCapture: (event: DragEvent) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        const files = Array.from(event.dataTransfer.files);
        if (!disabled && files.length) receive(files);
      },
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
