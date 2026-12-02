import { useT, Icon } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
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

const previews = {
  'mcp-server': ['MCP Server is coming soon', 'Connect compatible apps to this workspace.'],
  webhooks: ['Webhooks are coming soon', 'Send workspace events to another application.'],
} as const;

function IntegrationPanel({ tab }: { tab: string }) {
  const t = useT();
  const preview = previews[tab as keyof typeof previews];
  return preview ? <div className="difm-card"><EmptyState title={t(preview[0])} hint={t(preview[1])} /></div>
    : <ExternalMcpPanel key={tab} bridge={readBridge({ win: window })?.mcp} grantsOnly={tab === 'always-allow'} />;
}

export function Integrations() {
  const t = useT();
  const { tab, onTabChange } = usePageTab({ route: 'integrations', ids, fallback: 'external-mcp' });
  return (
    <section className="difm-page difm-page-integrations">
      <PageHeading kicker={t('Add-ons')} title={t('Integrations')}
        description={t('Outside connections in both directions — external MCP tool servers, this workspace’s MCP server, and outbound webhooks.')} />
      <TabBar ariaLabel={t('Integrations')} tabs={tabs.map(({ label, tag, ...item }) => ({ ...item, label: t(label), ...(tag ? { tag: t(tag) } : {}) }))} activeId={tab} onChange={onTabChange} />
      <section role="tabpanel" aria-label={t(tabs.find(({ id }) => id === tab)?.label ?? 'Integrations')}><IntegrationPanel tab={tab} /></section>
    </section>
  );
}
