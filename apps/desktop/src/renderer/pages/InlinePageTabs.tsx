import { useId } from 'react';
import { useT, type SettingsDialogTab } from '@jini-ai/ui';
import '@jini-ai/ui/settings-dialog.css';
import { SideTabs, type SideTabGroup } from '../components/SideTabs.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from '../shared/PageLayout.tsx';

type Props = { route: string; label: string; kicker: string; tabs: readonly [SettingsDialogTab, ...SettingsDialogTab[]];
  /** Section names mapped to tab ids: renders a grouped left list instead of a tab bar. */
  groups?: readonly { label: string; ids: readonly string[] }[] };

export function InlinePageTabs({ route, label, kicker, tabs, groups, useTHook = useT, usePageTabHook = usePageTab }: Props & {
  useTHook?: typeof useT; usePageTabHook?: typeof usePageTab;
}) {
  const group = useId();
  const t = useTHook();
  const { tab, onTabChange } = usePageTabHook({ route, ids: tabs.map(({ id }) => id), fallback: tabs[0].id });
  const active = tabs.find(({ id }) => id === tab) ?? tabs[0];
  const heading = <PageHeading title={t(active.title ?? active.label)} kicker={t(kicker)} description={active.subtitle} />;
  return <section className={`difm-page difm-inline-tabs difm-inline-${route}`}>
    {groups ? <div className="difm-side-layout">
      <SideTabs groups={sideGroups({ groups, tabs })} active={active.id} select={onTabChange} group={group} label={label} />
      <div className="difm-side-content">
        {heading}
        <TabPanel group={group} active={active.id}>{active.panel}</TabPanel>
      </div>
    </div> : <>
      {heading}
      <TabBar tabs={tabs.map((item) => ({ ...item, handle: `tab-${item.id}` }))} active={active.id} select={onTabChange} group={group} label={label} />
      <TabPanel group={group} active={active.id}>{active.panel}</TabPanel>
    </>}
  </section>;
}

function sideGroups({ groups, tabs }: Pick<Props, 'groups' | 'tabs'>): SideTabGroup[] {
  return (groups ?? []).map(({ label, ids }) => ({ label, tabs: ids.flatMap((id) => tabs.filter((tab) => tab.id === id)) }));
}
