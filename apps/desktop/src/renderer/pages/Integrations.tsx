import { useId, type ReactNode } from 'react';
import { Icon } from '@jini-ai/ui';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { Glyph } from '../components/ShellChrome.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { EmptyState, PageHeading } from './PageLayout.tsx';
import { readBridge } from '../bridge.ts';
import { ExternalMcpPanel } from './ExternalMcpPanel.tsx';
import './integrations.css';

const tabs = [
  { id: 'external-mcp', label: 'External MCP', icon: <Glyph name="plug-line" /> },
  { id: 'always-allow', label: 'Always allow', icon: <Glyph name="shield-check-line" /> },
  { id: 'mcp-server', label: 'MCP Server', icon: <Icon name="sliders" size={14} />, tag: 'Soon' },
  { id: 'webhooks', label: 'Webhooks', icon: <Glyph name="code-s-slash-line" />, tag: 'Soon' },
];
const ids = tabs.map(({ id }) => id);

function IntegrationPreview({ title, hint }: { title: string; hint: string }) {
  return <div className="difm-card"><EmptyState title={title} hint={hint} /></div>;
}

const panels: Readonly<Record<string, ReactNode>> = {
  'mcp-server': <IntegrationPreview title="MCP Server is coming soon" hint="Connect compatible apps to this workspace." />,
  webhooks: <IntegrationPreview title="Webhooks are coming soon" hint="Send workspace events to another application." />,
};

export function Integrations() {
  const group = useId();
  const { tab, onTabChange } = usePageTab({ route: 'integrations', ids, fallback: 'external-mcp' });
  return (
    <section className="difm-page difm-page-integrations">
      <PageHeading kicker="Add-ons" title="Integrations"
        description="Outside connections in both directions — external MCP tool servers, this workspace’s MCP server, and outbound webhooks." />
      <TabBar label="Integrations" tabs={tabs} active={tab} select={onTabChange} group={group} />
      <TabPanel group={group} active={tab}>{panels[tab] ?? <ExternalMcpPanel key={tab} bridge={readBridge({ win: window })?.mcp} grantsOnly={tab === 'always-allow'} />}</TabPanel>
    </section>
  );
}
