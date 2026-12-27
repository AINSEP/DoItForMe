import { useId } from 'react';
import { useT, type SettingsDialogTab } from '@jini-ai/ui';
import '@jini-ai/ui/settings-dialog.css';
import { SideTabs, type SideTabGroup } from '../components/SideTabs.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from '../shared/PageLayout.tsx';

type Props = { route: string; label: string; tabs: readonly [SettingsDialogTab, ...SettingsDialogTab[]];
  /** Section names mapped to tab ids: renders a grouped left list instead of a tab bar. */
  groups?: readonly { label: string; ids: readonly string[] }[];
  /** Sections shown inside another tab: address value to tab id. */
  aliases?: Readonly<Record<string, string>> };

export function InlinePageTabs({ route, label, tabs, groups, aliases = {}, useTHook = useT, usePageTabHook = usePageTab }: Props & {
  useTHook?: typeof useT; usePageTabHook?: typeof usePageTab;
}) {
  const group = useId();
  const t = useTHook();
  const { tab, onTabChange } = usePageTabHook({ route, ids: [...tabs.map(({ id }) => id), ...Object.keys(aliases)], fallback: tabs[0].id });
  const active = tabs.find(({ id }) => id === (aliases[tab] ?? tab)) ?? tabs[0];
  // Clicking the tab that is already showing keeps the section open inside it.
  const select = (id: string) => { if (!aliases[tab] || id !== active.id) onTabChange(id); };
  const heading = <PageHeading title={t(active.title ?? active.label)} description={active.subtitle} />;
  return <section className={`difm-page difm-inline-tabs difm-inline-${route}`}>
    {groups ? <div className="difm-side-layout">
      <SideTabs groups={sideGroups({ groups, tabs })} active={active.id} select={select} group={group} label={label} />
      <div className="difm-side-content">
        {heading}
        <TabPanel group={group} active={active.id}>{active.panel}</TabPanel>
      </div>
    </div> : <>
      {heading}
      <TabBar tabs={tabs.map((item) => ({ ...item, handle: `tab-${item.id}` }))} active={active.id} select={select} group={group} label={label} />
      <TabPanel group={group} active={active.id}>{active.panel}</TabPanel>
    </>}
  </section>;
}

function sideGroups({ groups, tabs }: Pick<Props, 'groups' | 'tabs'>): SideTabGroup[] {
  return (groups ?? []).map(({ label, ids }) => ({ label, tabs: ids.flatMap((id) => tabs.filter((tab) => tab.id === id)) }));
}
