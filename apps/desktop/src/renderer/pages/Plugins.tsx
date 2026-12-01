import { useState } from 'react';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { PluginRow } from '@jini-ai/admin/screens/plugins/PluginRow';
import { PluginRulesProvider } from '@jini-ai/admin/screens/plugins/rules-context';
import type { AdminPluginDto } from '@jini-ai/core/contracts/site/cms-plugins';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { PageHeading } from './PageLayout.tsx';
import { english, MarketplacePreview, PackagePreview, PackageUpload, packageTabIds, packageTabs, pluginRules, useEnglish } from './PackageLayout.tsx';

const sampleRows = [
  { id: 'recharts', name: 'Recharts', version: '0.1.0', tier: 'tier-3', enabled: true },
  { id: 'document-tools', name: 'Document Tools', version: '1.0.0', tier: 'tier-2', enabled: false },
  { id: 'word-count', name: 'Word Count', version: '1.0.0', tier: 'tier-3', enabled: false },
] satisfies Pick<AdminPluginDto, 'id' | 'name' | 'version' | 'tier' | 'enabled'>[];
const samples = sampleRows.map((row): AdminPluginDto => ({ ...row, source: 'built-in', status: 'valid', quarantine: null, errors: [], conflicts: [] }));

function PluginList({ downloaded }: { downloaded: boolean }) {
  const [plugins, setPlugins] = useState(samples);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [inspected, setInspected] = useState<string | null>(null);

  function toggle({ id }: { id: string }) {
    setPlugins((rows) => rows.map((row) => row.id === id ? { ...row, enabled: !row.enabled } : row));
  }

  return (
    <PluginRulesProvider rules={pluginRules}>
      {downloaded && <p className="difm-package-note">Built-in sample plugins stay in the package list.</p>}
      <ul className="difm-package-list">
        {plugins.map((plugin) => (
          <PluginRow key={plugin.id} plugin={plugin} t={english} useAdminLocaleHook={useEnglish}
            agentHandleBase={`plugins-${plugin.id}`} expanded={expanded === plugin.id}
            onToggleExpanded={() => setExpanded(expanded === plugin.id ? null : plugin.id)}
            onInspect={() => setInspected(plugin.name)}
            action={downloaded ? <button className="difm-button" type="button" disabled>Remove</button>
              : <button type="button" className="difm-button is-primary" onClick={() => toggle({ id: plugin.id })}
                aria-label={`${plugin.enabled ? 'Disable' : 'Enable'} ${plugin.name}`}>{plugin.enabled ? 'Disable' : 'Enable'}</button>} />
        ))}
      </ul>
      {inspected && <PackagePreview name={inspected} onClose={() => setInspected(null)} />}
    </PluginRulesProvider>
  );
}

export function Plugins() {
  const { tab, onTabChange } = usePageTab({ route: 'plugins', ids: packageTabIds, fallback: 'installed' });
  return (
    <section className="difm-page">
      <PageHeading kicker="Integrations" title="Plugins" description="Enable or disable sample plugins in this workspace." />
      <TabBar ariaLabel="Plugins" tabs={packageTabs} activeId={tab} onChange={onTabChange} />
      {tab === 'add' ? <PackageUpload /> : tab === 'marketplace' ? <MarketplacePreview />
        : <PluginList downloaded={tab === 'downloaded'} />}
    </section>
  );
}
