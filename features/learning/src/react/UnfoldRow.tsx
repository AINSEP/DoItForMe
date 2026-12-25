import { useId, useRef, type ReactNode } from 'react';
import type { LearningEvent } from '@difm/contracts/learning';

/** Which entry is open, and how to draw its details. */
export interface Unfold {
  openId: string | undefined;
  toggle: (id: string) => void;
  detail: (event: LearningEvent, close: () => void) => ReactNode;
}

/** A row and its details are one card: the details unfold under the row they belong to. */
export function UnfoldRow({ event, unfold, actions, className, children }: {
  event: LearningEvent; unfold: Unfold; actions?: ReactNode; className?: string; children: ReactNode;
}) {
  const panelId = useId();
  const row = useRef<HTMLButtonElement>(null);
  const open = event.id === unfold.openId;
  // The close button goes away with the panel, so focus returns to the row it came from.
  const close = () => { unfold.toggle(event.id); row.current?.focus(); };
  return <li className={['difm-learning-item', open && 'is-open', className].filter(Boolean).join(' ')}>
    <div className="difm-learning-head">
      <button ref={row} type="button" className="difm-learning-row" aria-expanded={open} aria-controls={panelId} onClick={() => unfold.toggle(event.id)}>
        <span className="difm-learning-chevron" aria-hidden="true" />
        {children}
      </button>
      {actions}
    </div>
    <div id={panelId} className="difm-learning-panel" hidden={!open}>{open && unfold.detail(event, close)}</div>
  </li>;
}
