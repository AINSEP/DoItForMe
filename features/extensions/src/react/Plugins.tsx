import type { ExtensionUi } from './ui.ts';
import { useId } from 'react';
import { PackagePanel, packageTabIds, packageTabs } from './PackageLayout.tsx';

export function Plugins({ ui }: { ui: ExtensionUi }) {
  const { useT, usePageTab } = ui;
  const t = useT();
  const group = useId();
  const { tab, onTabChange } = usePageTab({ route: 'plugins', ids: packageTabIds, fallback: 'installed' });
  return (
    <section className="difm-page">
      <ui.PageHeading kicker={t('Integrations')} title={t('Plugins')} description={t('Extend what Do It For Me can do.')} />
      <ui.TabBar label={t('Plugins')} tabs={packageTabs} active={tab} select={onTabChange} group={group} />
      <ui.TabPanel group={group} active={tab}><PackagePanel ui={ui} family="regular" tab={tab} /></ui.TabPanel>
    </section>
  );
}
