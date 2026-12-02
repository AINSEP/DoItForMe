import type { SettingsDialogTab } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import '@jini-ai/ui/settings-dialog.css';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from './PageLayout.tsx';
import './inline-tabs.css';

export function InlinePageTabs({ route, label, kicker, tabs }: {
  route: string; label: string; kicker: string; tabs: readonly [SettingsDialogTab, ...SettingsDialogTab[]];
}) {
  const { tab, onTabChange } = usePageTab({ route, ids: tabs.map(({ id }) => id), fallback: tabs[0].id });
  const active = tabs.find(({ id }) => id === tab) ?? tabs[0];
  return <section className={`difm-page difm-inline-tabs difm-inline-${route}`}>
    <PageHeading title={active.title ?? active.label} description={active.subtitle} kicker={kicker} />
    <TabBar tabs={tabs.map((item) => ({ ...item, handle: `tab-${item.id}` }))}
      activeId={active.id} onChange={onTabChange} ariaLabel={label} />
    <div role="tabpanel" aria-label={active.label} tabIndex={0}>{active.panel}</div>
  </section>;
}
