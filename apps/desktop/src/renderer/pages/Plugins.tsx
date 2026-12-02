import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from './PageLayout.tsx';
import { PackagePanel, packageTabIds, packageTabs } from './PackageLayout.tsx';

export function Plugins() {
  const t = useT();
  const { tab, onTabChange } = usePageTab({ route: 'plugins', ids: packageTabIds, fallback: 'installed' });
  return (
    <section className="difm-page">
      <PageHeading kicker={t('Integrations')} title={t('Plugins')} description={t('Extend what Do It For Me can do.')} />
      <TabBar ariaLabel={t('Plugins')} tabs={packageTabs.map(({ label, ...item }) => ({ ...item, label: t(label), ...('tag' in item ? { tag: t(item.tag) } : {}) }))} activeId={tab} onChange={onTabChange} />
      <PackagePanel family="regular" tab={tab} />
    </section>
  );
}
