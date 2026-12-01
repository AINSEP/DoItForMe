import type { ReactNode } from 'react';
import { Icon, ExternalMcpTab } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { Glyph } from '../components/ShellChrome.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { EmptyState, PageHeading } from './PageLayout.tsx';
import './integrations.css';

const tabs = [
  { id: 'external-mcp', label: 'External MCP', icon: <Glyph name="plug-line" /> },
  { id: 'always-allow', label: 'Always allow', icon: <Glyph name="shield-check-line" /> },
  { id: 'mcp-server', label: 'MCP Server', icon: <Icon name="sliders" size={14} />, tag: 'Soon' },
  { id: 'webhooks', label: 'Webhooks', icon: <Glyph name="code-s-slash-line" />, tag: 'Soon' },
];
const ids = tabs.map(({ id }) => id);

const previewDependencies = {
  port: {
    fetchSources: async () => [],
    addSource: async () => ({ ok: false, message: 'Server connections are unavailable in this preview.' }),
    removeSource: async () => false,
  },
};
function IntegrationPreview({ title, hint }: { title: string; hint: string }) {
  return <div className="difm-card"><EmptyState title={title} hint={hint} /></div>;
}

const panels: Readonly<Record<string, ReactNode>> = {
  'external-mcp': <ExternalMcpTab dependencies={previewDependencies} />,
  'always-allow': <IntegrationPreview title="No tools are always allowed" hint="Tools from configured MCP servers will appear here." />,
  'mcp-server': <IntegrationPreview title="MCP Server is coming soon" hint="Connect compatible apps to this workspace." />,
  webhooks: <IntegrationPreview title="Webhooks are coming soon" hint="Send workspace events to another application." />,
};

export function Integrations() {
  const { tab, onTabChange } = usePageTab({ route: 'integrations', ids, fallback: 'external-mcp' });
  return (
    <section className="difm-page difm-page-integrations">
      <PageHeading kicker="Add-ons" title="Integrations"
        description="Outside connections in both directions — external MCP tool servers, this workspace’s MCP server, and outbound webhooks." />
      <TabBar ariaLabel="Integrations" tabs={tabs} activeId={tab} onChange={onTabChange} />
      <section role="tabpanel" aria-label={tabs.find(({ id }) => id === tab)?.label}>{panels[tab]}</section>
    </section>
  );
}
