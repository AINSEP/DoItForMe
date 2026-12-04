import { useT } from '@jini-ai/ui';
import { IconButton } from '../../components/IconButton.tsx';
import { useEffect, useId, useRef, type ReactNode } from 'react';

export function SigningDialog({ title, close, children, busy = false }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="difm-sign-dialog" aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
    <header className="difm-sign-dialog-head"><h3 id={id}>{title}</h3>
      <IconButton icon="close-line" label={t('Close')} onClick={close} disabled={busy} />
    </header>
    {children}
  </dialog>;
}
