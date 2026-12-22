import { agentHandle } from '@jini-ai/core/agent-handles';
import { useT } from '@jini-ai/ui';
import { resolveTabBarKeyTarget } from '@jini-ai/ui/tab-strip';
import type { KeyboardEvent, ReactNode } from 'react';
import './section-tabs.css';

type SectionTab = { id: string; label: string; icon?: ReactNode; tag?: string; handle?: string };

function moveTab({ event, tabs, active, select }: {
  event: KeyboardEvent<HTMLDivElement>; tabs: readonly SectionTab[]; active: string; select: (id: string) => void;
}) {
  // Jini's resolver is left-to-right only; mirror the arrow keys in right-to-left layouts.
  const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
  const mirrored: Record<string, string> = { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' };
  const key = rtl ? mirrored[event.key] ?? event.key : event.key;
  const next = resolveTabBarKeyTarget({ tabs, activeId: active, key });
  const target = next === null ? undefined : tabs[next];
  if (next === null || !target) return;
  event.preventDefault();
  event.currentTarget.querySelectorAll('button')[next]?.focus();
  select(target.id);
}

export function TabBar({ tabs, active, select, group, label }: {
  tabs: readonly SectionTab[]; active: string; select: (id: string) => void; group: string; label: string;
}) {
  const t = useT();
  return <div className="difm-tab-bar" role="tablist" aria-label={t(label)}
    onKeyDown={(event) => moveTab({ event, tabs, active, select })}>
    {tabs.map(({ id, label, icon, tag, handle }) => <button key={id} type="button" role="tab" id={group + '-' + id}
      aria-controls={group + '-panel'} aria-selected={id === active} tabIndex={id === active ? 0 : -1}
      onClick={() => select(id)} {...(handle ? agentHandle({ handle }, { role: 'button', label }) : {})}>
      {icon && <span className="difm-tab-icon" aria-hidden="true">{icon}</span>}
      {t(label)}
      {tag && <small>{t(tag)}</small>}
    </button>)}
  </div>;
}

export function TabPanel({ group, active, children }: { group: string; active: string; children: ReactNode }) {
  return <div className="difm-tab-panel" role="tabpanel" id={group + '-panel'}
    aria-labelledby={group + '-' + active} tabIndex={0}>{children}</div>;
}
