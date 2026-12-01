import { useState } from 'react';
import { AgentPluginRow, type AgentPluginRowStateControl } from '@jini-ai/admin/screens/plugins/AgentPluginRow';
import { PluginRulesProvider } from '@jini-ai/admin/screens/plugins/rules-context';
import type { AgentPluginListRow } from '@jini-ai/admin/agent-plugins/models';
import { InlinePageTabs } from './InlinePageTabs.tsx';
import { english, MarketplacePreview, PackagePreview, PackageUpload, packageTabs, pluginRules } from './PackageLayout.tsx';

const sampleRows: Pick<AgentPluginListRow, 'pluginId' | 'displayName' | 'description' | 'enabled' | 'maturity'>[] = [
  { pluginId: 'charts', displayName: 'Recharts', description: 'Draw bar, line and pie charts for your data.', enabled: true },
  { pluginId: 'documents', displayName: 'Document Tools', description: 'Summarize documents and extract the details you need.', enabled: false },
  { pluginId: 'design', displayName: 'UI/UX Design', description: 'Explore layouts, accessible controls and interaction patterns.', enabled: false },
  { pluginId: 'github', displayName: 'GitHub', description: 'Help with repository issues and pull requests.', enabled: true },
  { pluginId: 'composio', displayName: 'Composio', description: 'Connect tools and accounts you already use.', enabled: false, maturity: 'soon' },
  { pluginId: 'tables', displayName: 'Spreadsheet Tools', description: 'Work with tabular data and prepare summaries.', enabled: false },
  { pluginId: 'research', displayName: 'Research', description: 'Collect citations and organize findings.', enabled: true },
  { pluginId: 'tasks', displayName: 'Task Planner', description: 'Break a request into steps and track progress.', enabled: false },
  { pluginId: 'notes', displayName: 'Notes', description: 'Turn a conversation into structured notes.', enabled: false },
];
const samples = sampleRows.map((row): AgentPluginListRow => ({
  ...row, version: '0.1.0', origin: 'bundled', keywords: [], skills: [], mcpServerIds: [],
}));

function AgentPluginList({ downloaded }: { downloaded: boolean }) {
  const [plugins, setPlugins] = useState(samples);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [inspected, setInspected] = useState<string | null>(null);

  function controls({ pluginId }: { pluginId: string }): AgentPluginRowStateControl {
    const toggle = () => setPlugins((rows) => rows.map((row) => row.pluginId === pluginId ? { ...row, enabled: !row.enabled } : row));
    return downloaded ? { kind: 'remove-or-enable', onRemove: toggle, onEnable: toggle } : { kind: 'toggle', onToggleEnabled: toggle };
  }

  return (
    <PluginRulesProvider rules={pluginRules}>
      <p className="difm-package-note difm-agent-plugins-lede">
        {downloaded ? 'Sample packages available in this workspace.' : 'Sample packages installed in this workspace. Switch a package on to preview its enabled state.'}
      </p>
      <ul className="difm-package-list">
        {plugins.map((plugin) => <AgentPluginRow key={plugin.pluginId} plugin={plugin} locale="en" t={english}
          expanded={expanded === plugin.pluginId} busy={false} agentHandleBase={`agent-plugin-${plugin.pluginId}`}
          onToggleExpanded={() => setExpanded(expanded === plugin.pluginId ? null : plugin.pluginId)}
          onInspect={() => setInspected(plugin.displayName ?? plugin.pluginId)}
          uninstallNoteId="difm-agent-plugins-note" stateControl={controls({ pluginId: plugin.pluginId })} />)}
      </ul>
      <p id="difm-agent-plugins-note" className="difm-package-note difm-agent-plugins-footer">Sample packages are available to inspect.</p>
      {inspected && <PackagePreview name={inspected} onClose={() => setInspected(null)} />}
    </PluginRulesProvider>
  );
}

export function AgentPlugins() {
  const shared = { title: 'Agent Plugins', subtitle: 'Portable packages installed for this workspace.' };
  const [installed, downloaded, add, marketplace] = packageTabs;
  return <InlinePageTabs route="agent-plugins" label="Agent Plugins" kicker="Plugins" tabs={[
    { ...installed, ...shared, panel: <AgentPluginList downloaded={false} /> },
    { ...downloaded, ...shared, panel: <AgentPluginList downloaded /> },
    { ...add, ...shared, panel: <PackageUpload /> },
    { ...marketplace, ...shared, navHint: 'Soon', panel: <MarketplacePreview /> },
  ]} />;
}
