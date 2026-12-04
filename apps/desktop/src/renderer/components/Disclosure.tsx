import { useT } from '@jini-ai/ui';
import type { ReactNode } from 'react';
import './disclosure.css';

/** Quiet "More options" row: keeps the essentials first and the rest one click away. */
export function Disclosure({ label, defaultOpen = false, className, children }: {
  /** Already translated. */ label?: string; defaultOpen?: boolean; className?: string; children: ReactNode;
}) {
  const t = useT();
  return <details className={className ? `difm-disclosure ${className}` : 'difm-disclosure'} open={defaultOpen || undefined}>
    <summary>{label ?? t('More options')}</summary>
    <div className="difm-disclosure-body">{children}</div>
  </details>;
}
