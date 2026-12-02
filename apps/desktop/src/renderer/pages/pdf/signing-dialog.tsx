import { useEffect, useId, useRef, type ReactNode } from 'react';

export function SigningDialog({ title, close, children, busy = false }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="difm-sign-dialog" aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
    <h3 id={id}>{title}</h3>
    {children}
  </dialog>;
}
