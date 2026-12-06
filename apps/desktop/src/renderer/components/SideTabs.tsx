import { agentHandle } from '@jini-ai/core/agent-handles';
import { useT } from '@jini-ai/ui';
import type { KeyboardEvent, ReactNode } from 'react';
import './side-tabs.css';

type SideTab = { id: string; label: string; icon?: ReactNode };
export type SideTabGroup = { label: string; tabs: readonly SideTab[] };

/** Vertical, grouped tabs with a native section picker when the content pane is narrow. */
export function SideTabs({ groups, active, select, group, label }: {
  groups: readonly SideTabGroup[]; active: string; select: (id: string) => void; group: string; label: string;
}) {
  const t = useT();
  const flat = groups.flatMap((entry) => entry.tabs);
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = flat.findIndex(({ id }) => id === active);
    const next = ({ ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: flat.length - 1 } as Record<string, number>)[event.key];
    const target = next === undefined ? undefined : flat[(next + flat.length) % flat.length];
    if (!target) return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLButtonElement>(`[id="${group}-${target.id}"]`)?.focus();
    select(target.id);
  };
  return <>
    <div className="difm-side-tabs" role="tablist" aria-orientation="vertical" aria-label={t(label)} onKeyDown={move}>
      {groups.map((entry) => <div className="difm-side-tab-group" role="presentation" key={entry.label}>
        <p className="difm-side-tab-heading" aria-hidden="true">{t(entry.label)}</p>
        {entry.tabs.map(({ id, label: text, icon }) => <button key={id} type="button" role="tab" id={`${group}-${id}`}
          aria-controls={`${group}-panel`} aria-selected={id === active} tabIndex={id === active ? 0 : -1}
          onClick={() => select(id)} {...agentHandle({ handle: `tab-${id}` }, { role: 'button', label: text })}>
          {icon && <span className="difm-tab-icon" aria-hidden="true">{icon}</span>}
          <span>{t(text)}</span>
        </button>)}
      </div>)}
    </div>
    <label className="difm-side-picker">{t(label)}
      <select value={active} aria-controls={`${group}-panel`} onChange={(event) => select(event.currentTarget.value)}>
        {groups.map((entry) => <optgroup key={entry.label} label={t(entry.label)}>
          {entry.tabs.map(({ id, label: text }) => <option key={id} value={id}>{t(text)}</option>)}
        </optgroup>)}
      </select>
    </label>
  </>;
}
