import { InlinePageTabs } from './InlinePageTabs.tsx';
import { PackagePanel, packageTabs } from './PackageLayout.tsx';

export function AgentPlugins() {
  const shared = { title: 'Agent Plugins', subtitle: 'Portable packages that give your assistant skills and tools.' };
  const tabs = packageTabs.map((tab) => ({ ...tab, ...shared, panel: <PackagePanel family="agent" tab={tab.id} /> }));
  return <InlinePageTabs route="agent-plugins" label="Agent Plugins" kicker="Plugins" tabs={[tabs[0]!, ...tabs.slice(1)]} />;
}
