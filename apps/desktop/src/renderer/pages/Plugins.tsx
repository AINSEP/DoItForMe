import { useT } from '@jini-ai/ui';
import { useId } from 'react';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from '../shared/PageLayout.tsx';
import { PackagePanel, packageTabIds, packageTabs } from './PackageLayout.tsx';

export function Plugins() {
  const t = useT();
  const group = useId();
  const { tab, onTabChange } = usePageTab({ route: 'plugins', ids: packageTabIds, fallback: 'installed' });
  return (
    <section className="difm-page">
      <PageHeading kicker={t('Integrations')} title={t('Plugins')} description={t('Extend what Do It For Me can do.')} />
      <TabBar label={t('Plugins')} tabs={packageTabs} active={tab} select={onTabChange} group={group} />
      <TabPanel group={group} active={tab}><PackagePanel family="regular" tab={tab} /></TabPanel>
    </section>
  );
}
