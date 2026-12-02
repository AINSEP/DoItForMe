import { useId } from 'react';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from './PageLayout.tsx';
import { PackagePanel, packageTabIds, packageTabs } from './PackageLayout.tsx';

export function Plugins() {
  const group = useId();
  const { tab, onTabChange } = usePageTab({ route: 'plugins', ids: packageTabIds, fallback: 'installed' });
  return (
    <section className="difm-page">
      <PageHeading kicker="Integrations" title="Plugins" description="Extend what Do It For Me can do." />
      <TabBar label="Plugins" tabs={packageTabs} active={tab} select={onTabChange} group={group} />
      <TabPanel group={group} active={tab}><PackagePanel family="regular" tab={tab} /></TabPanel>
    </section>
  );
}
