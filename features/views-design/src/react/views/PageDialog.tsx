import { useEffect, useRef, type ReactNode, type ComponentType } from 'react';

export function PageDialog({ title, close, children, DialogX }: { title: string; close: () => void; children: ReactNode; DialogX: ComponentType<{ onClose(): void }> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    // showModal() focuses the first button (Close), so typing was lost; start in the first field instead.
    dialog.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
  }, []);
  return <dialog className="difm-view-dialog" ref={dialog} aria-label={title} onCancel={(event) => {
    event.preventDefault();
    close();
  }}>
    <DialogX onClose={close} />
    <h2>{title}</h2>
    {children}
  </dialog>;
}
