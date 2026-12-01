import { SettingsDialogShell, type SettingsDialogTab } from '@jini-ai/ui';
import '@jini-ai/ui/settings-dialog.css';
import { usePageTab } from '../hooks/use-page-tab.ts';
import './inline-tabs.css';

export function InlinePageTabs({ route, label, kicker, tabs }: {
  route: string; label: string; kicker: string; tabs: readonly [SettingsDialogTab, ...SettingsDialogTab[]];
}) {
  const { tab, onTabChange } = usePageTab({ route, ids: tabs.map(({ id }) => id), fallback: tabs[0].id });
  return <SettingsDialogShell tabs={tabs} activeTabId={tab} onActiveTabIdChange={onTabChange}
    className={`difm-inline-tabs difm-inline-${route}`} presentation="inline" fullscreenEnabled={false}
    labels={{ kicker, sidebarAriaLabel: label }} dialogAriaLabelledBy={`${route}-title`} />;
}
