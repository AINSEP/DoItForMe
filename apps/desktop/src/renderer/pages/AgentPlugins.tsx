import { useT } from '@jini-ai/ui';
import { InlinePageTabs } from './InlinePageTabs.tsx';
import { PackagePanel, packageTabs } from './PackageLayout.tsx';

export function AgentPlugins() {
  const t = useT();
  const shared = { title: t('Agent Plugins'), subtitle: t('Portable packages that give your assistant skills and tools.') };
  const tabs = packageTabs.map((tab) => ({ ...tab, ...shared, label: t(tab.label), ...('tag' in tab ? { tag: t(tab.tag) } : {}), panel: <PackagePanel family="agent" tab={tab.id} /> }));
  return <InlinePageTabs route="agent-plugins" label={t('Agent Plugins')} kicker={t('Plugins')} tabs={[tabs[0]!, ...tabs.slice(1)]} />;
}
