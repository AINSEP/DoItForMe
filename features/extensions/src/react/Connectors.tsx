import { useId, useMemo, useState } from 'react';
import { ConnectorsPage } from '@jini-ai/connectors/react';
import type { ConnectorsCopy } from '@jini-ai/connectors/ports';
import { createConnectorPorts } from './connector-ports.ts';
import { ExternalMcpPanel } from './ExternalMcpPanel.tsx';
import type { IntegrationActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import './integrations.css';
import './connectors.css';

const connectorTabs = (ui: ExtensionUi) => [
  { id: 'add', label: 'Add connector', icon: <ui.Glyph name="add-line" /> },
  { id: 'external-mcp', label: 'External MCP', icon: <ui.Glyph name="plug-line" /> },
  { id: 'always-allow', label: 'Always allow', icon: <ui.Glyph name="shield-check-line" /> },
];

function connectorCopy(t: (text: string) => string): ConnectorsCopy {
  return {
    pageTitle: t('Connectors'), settingsLink: '#/connectors?tab=external-mcp', settingsLabel: t('Settings'),
    searchPlaceholder: t('Search connectors'), showCommunityLabel: t('Show community connectors'),
    pasteUrlLabel: t('Server URL'), urlPlaceholder: t('https://example.com/mcp'),
    connectAction: t('Connect'), connectingAction: t('Connecting…'), connectedStatus: t('Added'),
    needsAuthStatus: t('Sign in'), disconnectAction: t('Remove'),
    verifiedBadge: t('Verified'), communityBadge: t('Community'),
    emptyState: t('No connectors found'), loadingState: t('Loading…'), errorState: t('Could not load connectors.'),
    invalidUrl: t('Enter an https address.'), retryAction: t('Retry'),
  };
}

/** The package's hooks reload whenever a port object changes, so the ports live as long as the bridge. */
function useConnectorPorts({ bridge, report }: { bridge: IntegrationActions | undefined; report: (message: string) => void }) {
  return useMemo(() => bridge && createConnectorPorts({ bridge, report }), [bridge, report]);
}

function AddConnector({ ui, useConnectorPortsHook = useConnectorPorts }: { ui: ExtensionUi; useConnectorPortsHook?: typeof useConnectorPorts }) {
  const t = ui.useT();
  const [problem, setProblem] = useState('');
  const ports = useConnectorPortsHook({ bridge: ui.readBridge()?.mcp, report: setProblem });
  if (!ports) return <div className="difm-card"><ui.EmptyState title={t('Open Do It For Me in the desktop app to manage MCP servers')} /></div>;
  return <>
    {problem && <p className="difm-connectors-problem" role="alert">{t(problem)}</p>}
    <ConnectorsPage catalog={ports.catalog} installer={ports.installer} marketplace={{ registry: ports.registry }} copy={connectorCopy(t)} />
  </>;
}

export function Connectors({ ui }: { ui: ExtensionUi }) {
  const { useT, usePageTab } = ui;
  const t = useT();
  const group = useId();
  const tabs = connectorTabs(ui);
  const { tab, onTabChange } = usePageTab({ route: 'connectors', ids: tabs.map(({ id }) => id), fallback: 'add' });
  return (
    <section className="difm-page difm-page-integrations difm-page-connectors">
      <ui.PageHeading title={t('Connectors')} />
      <ui.TabBar label={t('Connectors')} tabs={tabs} active={tab} select={onTabChange} group={group} />
      <ui.TabPanel group={group} active={tab}>
        {tab === 'add' ? <AddConnector ui={ui} />
          : <ExternalMcpPanel ui={ui} key={tab} bridge={ui.readBridge()?.mcp} grantsOnly={tab === 'always-allow'} />}
      </ui.TabPanel>
    </section>
  );
}
