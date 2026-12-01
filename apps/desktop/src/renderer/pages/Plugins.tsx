import { TabBar } from '@jini-ai/ui/tab-strip';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from './PageLayout.tsx';
import { MarketplacePreview, PackageUnavailable, PackageEmpty, packageTabIds, packageTabs } from './PackageLayout.tsx';

export function Plugins() {
  const { tab, onTabChange } = usePageTab({ route: 'plugins', ids: packageTabIds, fallback: 'installed' });
  return (
    <section className="difm-page">
      <PageHeading kicker="Integrations" title="Plugins" description="Extend what DoItForMe can do." />
      <TabBar ariaLabel="Plugins" tabs={packageTabs} activeId={tab} onChange={onTabChange} />
      {tab === 'add' ? <PackageUnavailable /> : tab === 'marketplace' ? <MarketplacePreview />
        : <PackageEmpty downloaded={tab === 'downloaded'} />}
    </section>
  );
}
