import { useT } from '@jini-ai/ui';
import type { ReactNode } from 'react';
import './disclosure.css';

/** Quiet "More options" row: keeps the essentials first and the rest one click away. */
export function Disclosure({ label = 'More options', defaultOpen = false, className, children }: {
  label?: string; defaultOpen?: boolean; className?: string; children: ReactNode;
}) {
  const t = useT();
  return <details className={className ? `difm-disclosure ${className}` : 'difm-disclosure'} open={defaultOpen || undefined}>
    <summary>{t(label)}</summary>
    <div className="difm-disclosure-body">{children}</div>
  </details>;
}
