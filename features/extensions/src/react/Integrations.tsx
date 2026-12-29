import { openRoute, readRoute, subscribeRoute } from '@difm/contracts/route-location';
import type { ExtensionUi } from './ui.ts';
import { useEffect, useId } from 'react';
import { integrationContentTabs } from '@difm/contracts';
import { AddOnTabContent, contentTabs } from './AddOnContentTab.tsx';
import './integrations.css';

/** Where a link to a tab that moved to the Connectors page should go now. */
export function movedIntegrationHash(hash: string) {
  const [path, query] = hash.split('?');
  const tab = new URLSearchParams(query).get('tab');
  // Always allow only listed per-tool grants; its old links open External MCP.
  return path === '/integrations' && (tab === 'external-mcp' || tab === 'always-allow') ? '/connectors?tab=external-mcp' : undefined;
}

function useMovedTabRedirect() {
  useEffect(() => {
    const redirect = () => {
      const moved = movedIntegrationHash(readRoute());
      if (moved) openRoute(moved, { replace: true });
    };
    redirect();
    return subscribeRoute(redirect);
  }, []);
}

export function Integrations({ ui, useMovedTabRedirectHook = useMovedTabRedirect }: { ui: ExtensionUi; useMovedTabRedirectHook?: typeof useMovedTabRedirect }) {
  const { useT, usePageTab } = ui;
  const t = useT();
  const group = useId();
  useMovedTabRedirectHook();
  const tabs = contentTabs(ui, integrationContentTabs);
  const { tab, onTabChange } = usePageTab({ route: 'integrations', ids: tabs.map(({ id }) => id), fallback: integrationContentTabs[0].id });
  const entry = integrationContentTabs.find(({ id }) => id === tab) ?? integrationContentTabs[0];
  return (
    <section className="difm-page difm-page-integrations">
      <ui.PageHeading title={t('Integrations')} description={t('Let other apps reach this workspace.')} />
      <ui.TabBar label={t('Integrations')} tabs={tabs} active={tab} select={onTabChange} group={group} />
      <ui.TabPanel group={group} active={tab}>
        <AddOnTabContent ui={ui} entry={entry} />
      </ui.TabPanel>
    </section>
  );
}
