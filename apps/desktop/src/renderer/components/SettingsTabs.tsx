import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import type { ReactNode } from 'react';
import './settings-tabs.css';
import './settings-layout.css';

type Section = { id: string; label: string; icon?: ReactNode };
export type TabGroup = { label: string; tabs: readonly Section[] };

/** Two rows of tabs: the groups on top, then the sections of the group being shown as one block of tabs. */
export function SettingsTabs({ groups, active, select, group, label, useTHook = useT }: {
  groups: readonly TabGroup[]; active: string; select: (id: string) => void; group: string; label: string; useTHook?: typeof useT;
}) {
  const t = useTHook();
  const current = groups.find(({ tabs }) => tabs.some(({ id }) => id === active)) ?? groups[0];
  if (!current) return null;
  // Choosing a group opens its first section.
  const open = (name: string) => {
    const first = groups.find((entry) => entry.label === name)?.tabs[0];
    if (first && name !== current.label) select(first.id);
  };
  return <div className="difm-settings-tabs">
    <TabBar ariaLabel={t(label)} activeId={current.label} onChange={open} tabs={groups.map((entry, index) => ({
      id: entry.label, label: t(entry.label), tabId: `${group}-group-${index}`, ariaControls: `${group}-sections`,
      handle: `tab-group-${entry.tabs[0]!.id}`,
    }))} />
    <div className="difm-block-tabs" id={`${group}-sections`}>
      <TabBar ariaLabel={t(current.label)} activeId={active} onChange={select} tabs={current.tabs.map(({ id, label: text, icon }) => ({
        id, label: t(text), icon, tabId: `${group}-${id}`, ariaControls: `${group}-panel`, handle: `tab-${id}`,
      }))} />
    </div>
  </div>;
}
