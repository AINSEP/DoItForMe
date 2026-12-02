import { useId } from 'react';
import { useT, type SettingsDialogTab } from '@jini-ai/ui';
import '@jini-ai/ui/settings-dialog.css';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from './PageLayout.tsx';

export function InlinePageTabs({ route, label, kicker, tabs }: {
  route: string; label: string; kicker: string; tabs: readonly [SettingsDialogTab, ...SettingsDialogTab[]];
}) {
  const group = useId();
  const t = useT();
  const { tab, onTabChange } = usePageTab({ route, ids: tabs.map(({ id }) => id), fallback: tabs[0].id });
  const active = tabs.find(({ id }) => id === tab) ?? tabs[0];
  return <section className={`difm-page difm-inline-tabs difm-inline-${route}`}>
    <PageHeading title={t(active.title ?? active.label)} kicker={t(kicker)} description={active.subtitle} />
    <TabBar tabs={tabs.map((item) => ({ ...item, handle: `tab-${item.id}` }))} active={active.id} select={onTabChange} group={group} label={label} />
    <TabPanel group={group} active={active.id}>{active.panel}</TabPanel>
  </section>;
}
