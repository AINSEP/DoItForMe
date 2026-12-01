import { useEffect, useRef, type ReactNode } from 'react';

export function PageDialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog className="difm-view-dialog" ref={dialog} aria-label={title} onCancel={(event) => {
    event.preventDefault();
    close();
  }}>
    <h2>{title}</h2>
    {children}
  </dialog>;
}
