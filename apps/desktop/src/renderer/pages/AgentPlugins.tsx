import { InlinePageTabs } from './InlinePageTabs.tsx';
import { MarketplacePreview, PackageEmpty, PackageUnavailable, packageTabs } from './PackageLayout.tsx';

export function AgentPlugins() {
  const shared = { title: 'Agent Plugins', subtitle: 'Portable packages that give your assistant skills and tools.' };
  const [installed, downloaded, add, marketplace] = packageTabs;
  return <InlinePageTabs route="agent-plugins" label="Agent Plugins" kicker="Plugins" tabs={[
    { ...installed, ...shared, panel: <PackageEmpty agent /> },
    { ...downloaded, ...shared, panel: <PackageEmpty agent downloaded /> },
    { ...add, ...shared, panel: <PackageUnavailable /> },
    { ...marketplace, ...shared, navHint: 'Soon', panel: <MarketplacePreview /> },
  ]} />;
}
