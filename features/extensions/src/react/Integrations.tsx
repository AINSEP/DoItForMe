import type { ExtensionUi } from './ui.ts';
import { useId,  } from 'react';
import { Icon } from '@jini-ai/ui';
import { ExternalMcpPanel } from './ExternalMcpPanel.tsx';
import './integrations.css';

const integrationTabs = (ui: ExtensionUi) => [
  { id: 'external-mcp', label: 'External MCP', icon: <ui.Glyph name="plug-line" /> },
  { id: 'always-allow', label: 'Always allow', icon: <ui.Glyph name="shield-check-line" /> },
  { id: 'mcp-server', label: 'MCP Server', icon: <Icon name="sliders" size={14} />, tag: 'Soon' },
  { id: 'webhooks', label: 'Webhooks', icon: <ui.Glyph name="code-s-slash-line" />, tag: 'Soon' },
];


const previews = {
  'mcp-server': ['MCP Server is coming soon', 'Connect compatible apps to this workspace.'],
  webhooks: ['Webhooks are coming soon', 'Send workspace events to another application.'],
} as const;

function IntegrationPanel({ ui, tab }: { tab: string } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const preview = previews[tab as keyof typeof previews];
  return preview ? <div className="difm-card"><ui.EmptyState title={t(preview[0])} hint={t(preview[1])} /></div>
    : <ExternalMcpPanel ui={ui} key={tab} bridge={ui.readBridge()?.mcp} grantsOnly={tab === 'always-allow'} />;
}

export function Integrations({ ui }: { ui: ExtensionUi }) {
  const { useT, usePageTab } = ui;
  const t = useT();
  const group = useId();
  const tabs = integrationTabs(ui);
  const { tab, onTabChange } = usePageTab({ route: 'integrations', ids: tabs.map(({ id }) => id), fallback: 'external-mcp' });
  return (
    <section className="difm-page difm-page-integrations">
      <ui.PageHeading kicker={t('Add-ons')} title={t('Integrations')}
        description={t('Outside connections in both directions — external MCP tool servers, this workspace’s MCP server, and outbound webhooks.')} />
      <ui.TabBar label={t('Integrations')} tabs={tabs} active={tab} select={onTabChange} group={group} />
      <ui.TabPanel group={group} active={tab}><IntegrationPanel ui={ui} tab={tab} /></ui.TabPanel>
    </section>
  );
}
