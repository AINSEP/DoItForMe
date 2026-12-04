import { agentHandle } from '@jini-ai/core/agent-handles';
import { useT } from '@jini-ai/ui';
import type { KeyboardEvent, ReactNode } from 'react';
import './side-tabs.css';

type SideTab = { id: string; label: string; icon?: ReactNode };
export type SideTabGroup = { label: string; tabs: readonly SideTab[] };

/** Vertical, grouped tab list: one place to scan a dozen sections without a wall of tabs (stacks into a scrolling row when narrow). */
export function SideTabs({ groups, active, select, group, label }: {
  groups: readonly SideTabGroup[]; active: string; select: (id: string) => void; group: string; label: string;
}) {
  const t = useT();
  const flat = groups.flatMap((entry) => entry.tabs);
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = flat.findIndex(({ id }) => id === active);
    const next = ({ ArrowUp: index - 1, ArrowLeft: index - 1, ArrowDown: index + 1, ArrowRight: index + 1, Home: 0, End: flat.length - 1 } as Record<string, number>)[event.key];
    const target = next === undefined ? undefined : flat[(next + flat.length) % flat.length];
    if (!target) return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLButtonElement>(`[id="${group}-${target.id}"]`)?.focus();
    select(target.id);
  };
  return <div className="difm-side-tabs" role="tablist" aria-orientation="vertical" aria-label={t(label)} onKeyDown={move}>
    {groups.map((entry) => <div className="difm-side-tab-group" role="presentation" key={entry.label}>
      <p className="difm-side-tab-heading" aria-hidden="true">{t(entry.label)}</p>
      {entry.tabs.map(({ id, label: text, icon }) => <button key={id} type="button" role="tab" id={`${group}-${id}`}
        aria-controls={`${group}-panel`} aria-selected={id === active} tabIndex={id === active ? 0 : -1}
        onClick={() => select(id)} {...agentHandle({ handle: `tab-${id}` }, { role: 'button', label: text })}>
        {icon && <span className="difm-tab-icon" aria-hidden="true">{icon}</span>}
        <span>{t(text)}</span>
      </button>)}
    </div>)}
  </div>;
}
