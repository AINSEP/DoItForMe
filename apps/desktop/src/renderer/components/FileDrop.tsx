import { useT } from '@jini-ai/ui';
import { useFileDropTarget } from '@jini-ai/ui/browser';
import { useRef } from 'react';
import type { DragEvent } from 'react';
import { Glyph } from '../shared/IconButton.tsx';
import './file-drop.css';

type DropReadError = { code: 'FILE_DROP_READ_FAILED'; message: string };

/** Capture native file drops before an editor consumes them. Internal drags can still reach the editor. */
export function useFileDrop(receive: (files: File[]) => void, disabled = false) {
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const target = useFileDropTarget((files) => {
    if (!disabledRef.current) receive(files);
  });
  const accepts = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  const over = target.draggingFiles && !disabled;
  const readError: DropReadError | undefined = target.dropReadError
    ? { code: 'FILE_DROP_READ_FAILED', message: target.dropReadError }
    : undefined;
  return {
    over,
    readError,
    handlers: {
      'data-file-drag': over || undefined,
      onDragEnterCapture: (event: DragEvent) => {
        if (accepts(event)) target.onDragEnter(event);
      },
      onDragOverCapture: (event: DragEvent) => {
        if (!accepts(event)) return;
        target.onDragOver(event);
        if (disabled) event.dataTransfer.dropEffect = 'none';
      },
      onDragLeaveCapture: (event: DragEvent) => {
        const related = event.relatedTarget;
        if (related instanceof Node && event.currentTarget.contains(related)) return;
        target.onDragLeave(event);
      },
      onDropCapture: (event: DragEvent) => {
        if (!accepts(event)) return;
        if (disabled) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        event.stopPropagation();
        target.onDrop(event);
      },
    },
  };
}

export function FileDropHint({ label, over, busy, readError }: {
  label: string; over?: boolean; busy?: boolean; readError?: DropReadError;
}) {
  const t = useT();
  return <>
    <p className="difm-file-drop-hint" data-over={over || undefined} role="status">
      <Glyph name="file-upload-line" size={17} />
      {busy ? t('Importing files…') : over ? t('Release to import files') : label}
    </p>
    {readError && <p role="alert" data-error-code={readError.code}>{t(readError.message)}</p>}
  </>;
}
