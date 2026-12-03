import { useT } from '@jini-ai/ui';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconButton } from '../../../renderer/components/IconButton.tsx';

export function RecordingDialog({ title, closeLabel, pending, close, children }: {
  title: string; closeLabel?: string; pending?: boolean; close: () => void; children: ReactNode;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.showModal();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="difm-dialog difm-dialog--small difm-recording-dialog" aria-labelledby={heading}
    onCancel={(event) => { event.preventDefault(); if (!pending) close(); }}>
    <h2 id={heading} className="jini-dialog-title">{title}</h2>
    <IconButton icon="close-line" label={closeLabel ?? t('Close')} className="difm-icon-button difm-recording-dialog-close"
      disabled={pending} onClick={close} />
    {children}
  </dialog>;
}
