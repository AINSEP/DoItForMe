import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { connectorContentTabs } from '@difm/contracts';
import { ConnectorsPage } from '@jini-ai/connectors/react';
import type { ConnectorCatalogPort, ConnectorListing, ConnectorsCopy } from '@jini-ai/connectors/ports';
import type { ConnectorErrorText, ConnectorsKit } from '@jini-ai/connectors/react';
import { Switch } from '@jini-ai/ui-kit/react';
import { AddOnTabContent, contentTabs } from './AddOnContentTab.tsx';
import { createConnectorPorts } from './connector-ports.ts';
import { ExternalMcpPanel } from './ExternalMcpPanel.tsx';
import { failureText } from './failures.ts';
import type { IntegrationActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import '@jini-ai/ui-kit/react/native/dialog.css';
import '@jini-ai/connectors/react/styles.css';
import './integrations.css';

const connectorTabs = (ui: ExtensionUi) => [
  { id: 'add', label: 'Your connectors', icon: <ui.Glyph name="add-line" /> },
  { id: 'external-mcp', label: 'External MCP', icon: <ui.Glyph name="plug-line" /> },
  { id: 'always-allow', label: 'Always allow', icon: <ui.Glyph name="shield-check-line" /> },
  ...contentTabs(ui, connectorContentTabs),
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
    invalidUrl: t('Enter an https address.'), retryAction: t('Retry'), ...addedCopy(t),
  };
}

/** Words for the added list and the add dialog, which the package would otherwise show in English. */
function addedCopy(t: (text: string) => string) {
  return {
    addConnectorAction: t('Add connector'), closeAction: t('Close'), noneAddedState: t('No connectors added yet'),
    enabledLabel: t('Enabled'), disabledStatus: t('Turned off'), loadMoreAction: t('Load more'),
    offlineStatus: t('Offline'), errorStatus: t('Error'), checkingStatus: t('Checking…'),
  };
}

/** The package's hooks reload whenever a port object changes, so the ports live as long as the bridge. */
function useConnectorPorts({ bridge, report, confirmRemove }: { bridge: IntegrationActions | undefined;
  report: (message: string) => void; confirmRemove: Parameters<typeof createConnectorPorts>[0]['confirmRemove'] }) {
  return useMemo(() => bridge && createConnectorPorts({ bridge, report, confirmRemove }), [bridge, report, confirmRemove]);
}

/** The add dialog searches the public registry, so our own services reach it as curated entries. */
function useCurated(catalog: ConnectorCatalogPort | undefined) {
  const [curated, setCurated] = useState<readonly ConnectorListing[]>([]);
  useEffect(() => {
    // The catalog port has already shown the reason for a failed read on the page.
    void catalog?.list().then(({ listings }) => setCurated(listings), () => undefined);
  }, [catalog]);
  return curated;
}

type Question = { name: string; answer: (agreed: boolean) => void };

function useRemoveQuestion() {
  const [question, setQuestion] = useState<Question>();
  const confirmRemove = useCallback(({ label }: { label: string }) => new Promise<boolean>((resolve) => {
    setQuestion({ name: label, answer: (agreed) => { setQuestion(undefined); resolve(agreed); } });
  }), []);
  return { question, confirmRemove };
}

/** The package's window closes with a word; this one is the app's own, so it closes with an X like the rest. */
function connectorDialog(WorkspaceDialog: ExtensionUi['WorkspaceDialog']): ConnectorsKit['Dialog'] {
  return function ConnectorDialog({ title, closeLabel, className, pending, onClose, children }) {
    return <WorkspaceDialog title={title} closeLabel={closeLabel} size="large" pending={pending} onClose={onClose}>
      <div className={`difm-dialog-body ${className}`}>{children}</div>
    </WorkspaceDialog>;
  };
}

const connectorErrorText: ConnectorErrorText = (code, error) =>
  code === 'CONNECTOR_LIST_FAILED' && error.cause instanceof Error
    ? `${error.message} ${failureText(error.cause)}`
    : undefined;

function AddConnector({ ui, useConnectorPortsHook = useConnectorPorts, useRemoveQuestionHook = useRemoveQuestion, useCuratedHook = useCurated }: {
  ui: ExtensionUi; useConnectorPortsHook?: typeof useConnectorPorts; useRemoveQuestionHook?: typeof useRemoveQuestion;
  useCuratedHook?: typeof useCurated;
}) {
  const t = ui.useT();
  const [problem, setProblem] = useState('');
  const { question, confirmRemove } = useRemoveQuestionHook();
  const ports = useConnectorPortsHook({ bridge: ui.readBridge()?.mcp, report: setProblem, confirmRemove });
  const curated = useCuratedHook(ports?.catalog);
  // A new component on every render would remount the open window and lose what was typed in it.
  const Dialog = useMemo(() => connectorDialog(ui.WorkspaceDialog), [ui.WorkspaceDialog]);
  if (!ports) return <div className="difm-card"><ui.EmptyState title={t('Open Do It For Me in the desktop app to manage MCP servers')} /></div>;
  return <>
    {problem && <p className="difm-connectors-problem" role="alert">{t(problem)}</p>}
    <ConnectorsPage catalog={ports.catalog} curated={curated} installer={ports.installer} marketplace={{ registry: ports.registry }}
      copy={connectorCopy(t)} errorText={connectorErrorText} kit={{ Dialog, Switch }} showTitle={false} showSettingsLink={false} />
    <ui.ConfirmDialog open={Boolean(question)} title={t('Move “{name}” to Trash?', { name: question?.name ?? '' })}
      confirmLabel={t('Move to Trash')} cancelLabel={t('Cancel')}
      onCancel={() => question?.answer(false)} onConfirm={() => question?.answer(true)} />
  </>;
}

function connectorPanel(ui: ExtensionUi, tab: string) {
  if (tab === 'add') return <AddConnector ui={ui} />;
  if (tab === 'external-mcp' || tab === 'always-allow') {
    return <ExternalMcpPanel ui={ui} key={tab} bridge={ui.readBridge()?.mcp} grantsOnly={tab === 'always-allow'} />;
  }
  const entry = connectorContentTabs.find(({ id }) => id === tab);
  return entry && <AddOnTabContent ui={ui} entry={entry} />;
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
        {connectorPanel(ui, tab)}
      </ui.TabPanel>
    </section>
  );
}
