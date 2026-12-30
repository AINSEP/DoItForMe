import { useRef } from 'react';
import { useT } from '@jini-ai/ui';
import { useFileDropTarget } from '@jini-ai/ui/browser';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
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

/** The click counterpart of dropping files on a page. */
export function ImportButton({ label, accept, busy, onFiles }: { label: string; accept: string; busy?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <IconButton className="difm-button" icon="upload-2-line" label={label} disabled={busy} onClick={() => input.current?.click()} />
    <input ref={input} type="file" hidden multiple accept={accept} aria-label={label} onChange={(event) => {
      const files = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = '';
      if (files.length) onFiles(files);
    }} />
  </>;
}

export function FileDropHint({ label, over, busy }: { label: string; over?: boolean; busy?: boolean }) {
  const t = useT();
  return <p className="difm-file-drop-hint" data-over={over || undefined} role="status">
    <Glyph name="file-upload-line" size={17} />
    {busy ? t('Importing files…') : over ? t('Release to import files') : label}
  </p>;
}
