import type { ComponentPropsWithRef, ReactNode, ComponentType } from 'react';

export function PageDialog({ title, close, children, DialogX, binding }: {
  title: string; close: () => void; children: ReactNode; DialogX: ComponentType<{ onClose(): void }>;
  binding: Pick<ComponentPropsWithRef<'dialog'>, 'ref' | 'onCancel'>;
}) {
  return <dialog className="difm-view-dialog" {...binding} aria-label={title}>
    <DialogX onClose={close} />
    <h2>{title}</h2>
    {children}
  </dialog>;
}
