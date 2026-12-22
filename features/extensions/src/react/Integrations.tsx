import type { ExtensionUi } from './ui.ts';
import { useEffect, useId } from 'react';
import { Icon } from '@jini-ai/ui';
import './integrations.css';

const integrationTabs = (ui: ExtensionUi) => [
  { id: 'mcp-server', label: 'MCP Server', icon: <Icon name="sliders" size={14} />, tag: 'Soon' },
  { id: 'webhooks', label: 'Webhooks', icon: <ui.Glyph name="code-s-slash-line" />, tag: 'Soon' },
];

const previews = {
  'mcp-server': ['MCP Server is coming soon', 'Connect compatible apps to this workspace.'],
  webhooks: ['Webhooks are coming soon', 'Send workspace events to another application.'],
} as const;

/** Where a link to a tab that moved to the Connectors page should go now. */
export function movedIntegrationHash(hash: string) {
  const [path, query] = hash.split('?');
  const tab = new URLSearchParams(query).get('tab');
  return path === '#/integrations' && (tab === 'external-mcp' || tab === 'always-allow') ? `#/connectors?tab=${tab}` : undefined;
}

function useMovedTabRedirect() {
  useEffect(() => {
    const redirect = () => {
      const moved = movedIntegrationHash(location.hash);
      if (moved) location.replace(moved);
    };
    redirect();
    window.addEventListener('hashchange', redirect);
    return () => window.removeEventListener('hashchange', redirect);
  }, []);
}

export function Integrations({ ui, useMovedTabRedirectHook = useMovedTabRedirect }: { ui: ExtensionUi; useMovedTabRedirectHook?: typeof useMovedTabRedirect }) {
  const { useT, usePageTab } = ui;
  const t = useT();
  const group = useId();
  useMovedTabRedirectHook();
  const tabs = integrationTabs(ui);
  const { tab, onTabChange } = usePageTab({ route: 'integrations', ids: tabs.map(({ id }) => id), fallback: 'mcp-server' });
  const [title, hint] = previews[tab as keyof typeof previews] ?? previews['mcp-server'];
  return (
    <section className="difm-page difm-page-integrations">
      <ui.PageHeading title={t('Integrations')} description={t('Let other apps reach this workspace.')} />
      <ui.TabBar label={t('Integrations')} tabs={tabs} active={tab} select={onTabChange} group={group} />
      <ui.TabPanel group={group} active={tab}>
        <div className="difm-card"><ui.EmptyState title={t(title)} hint={t(hint)} /></div>
      </ui.TabPanel>
    </section>
  );
}
