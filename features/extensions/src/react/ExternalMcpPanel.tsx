import { actionableFailure } from './failures.ts';
import type { IntegrationActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import { useEffect, useState, type FormEvent } from 'react';
import { InstallTabCard, InstallTabOption } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import '@jini-ai/admin/shell/components/InstallTabCard/install-tab-card.css';
import { mcpSourceInput, type McpSourceInput, type McpSourceView } from '@difm/contracts';
import type { SecretSummary } from '@difm/contracts';

type Operation = () => Promise<void>;
type Run = (operation: Operation) => void;

function addFromForm({ event, bridge, run }: { event: FormEvent<HTMLFormElement>; bridge: IntegrationActions; run: Run }) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  run(async () => {
    const common = { label: data.get('name'), transport: data.get('transport') };
    const input = common.transport === 'stdio'
      ? { ...common, command: data.get('command'), args: JSON.parse(String(data.get('args') || '[]')) as unknown }
      : { ...common, url: data.get('url') };
    const parsed = mcpSourceInput.safeParse(input);
    if (!parsed.success) throw new Error('Enter a name and a valid endpoint or command. Stdio arguments must be a JSON array of strings.');
    await bridge.runAdd(parsed.data);
    form.reset();
  });
}

function AddMcpSource({ ui, bridge, busy, run }: { bridge: IntegrationActions; busy: boolean; run: Run } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [transport, setTransport] = useState<McpSourceInput['transport']>('http');
  return <InstallTabCard titleId="difm-mcp-add" title={t('Add MCP server')}>
    <InstallTabOption>
      <form className="difm-mcp-form" onSubmit={(event) => addFromForm({ event, bridge, run })}>
        <label>{t('Name')}<input name="name" maxLength={80} required /></label>
        <label>{t('Transport')}<select aria-label={t('Transport')} name="transport" value={transport} onChange={(event) => setTransport(event.target.value === 'stdio' ? 'stdio' : 'http')}>
          <option value="http">{t('Streamable HTTP')}</option><option value="stdio">{t('Stdio')}</option>
        </select></label>
        {transport === 'http'
          ? <label>{t('URL')}<input name="url" type="url" placeholder={t('https://example.com/mcp')} maxLength={2048} required /></label>
          : <><label>{t('Command')}<input name="command" maxLength={1024} required /></label>
            <label>{t('Arguments')}<input name="args" placeholder={t('["/path/to/server.js"]')} /></label>
            <p>{t('Adding a stdio server runs the command on this computer. Use a command you trust.')}</p></>}
        <p>{t('Assign a saved secret after adding the server.')}</p>
        <p>{t('For bundled plugins that ask you to sign in, use the connect card in Agent Plugins.')}</p>
        <button className="difm-button is-primary" disabled={busy} type="submit">{t('Add server')}</button>
      </form>
    </InstallTabOption>
  </InstallTabCard>;
}

function McpFailureNote({ ui, failure }: { failure: NonNullable<McpSourceView['failure']> } & { ui: ExtensionUi }) {
  const t = ui.useT();
  if (failure.reason === 'catalog-budget') return <p className="difm-mcp-failure" role="status">{failure.message}</p>;
  const { reason, seconds = 0, status = 0 } = failure;
  const text = {
    timeout: t('The server did not answer within {seconds} seconds. Try Check connection again; a first start can download the server.', { seconds }),
    'not-found': t('The command was not found on this computer. Check that it is installed.'),
    stopped: t('The server process stopped while starting. Check the command and its arguments.'),
    http: t('The server answered with HTTP {status}.', { status }),
    unreadable: t('The server sent a reply that is not valid MCP.'),
    unreachable: t('The server could not be reached. Check the URL and your connection.'),
    unknown: t('The connection failed. Try Check connection again.'),
  }[reason];
  return <p className="difm-mcp-failure" role="status">{text}</p>;
}

const readiness = { ready: 'Ready', disabled: 'Plugin disabled', offline: 'Offline', stale: 'Stale', checking: 'Checking', 'sign-in-required': 'Sign-in required' };

function McpCredentialForm({ ui, source, bridge, busy, run }: { source: McpSourceView; bridge: IntegrationActions; busy: boolean; run: Run } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [rows, setRows] = useState<SecretSummary[]>();
  const [error, setError] = useState(false);
  const secrets = ui.readBridge()?.secrets;
  useEffect(() => {
    let current = true;
    void secrets?.list().then((value) => { if (current) setRows(value); }).catch((error: unknown) => { if (current && actionableFailure(error)) setError(true); });
    return () => { current = false; };
  }, [secrets]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentialId = String(fields.get('credentialId') ?? '') || null;
    const envName = String(fields.get('envName') ?? '') || undefined;
    run(async () => {
      await bridge.runCredential({ id: source.id, credentialId, envName });
      await bridge.runCheck({ id: source.id });
    });
  };
  if (error) return <p role="alert">{t('Could not list saved secrets.')}</p>;
  if (!rows) return null;
  const stdio = source.transport === 'stdio';
  return <form className="difm-mcp-form" onSubmit={submit}>
    <label>{stdio ? t('Environment secret') : t('Bearer token')}<select name="credentialId" defaultValue={source.credential?.id ?? ''}>
      <option value="">{t('None')}</option>
      {rows.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
    </select></label>
    {stdio && <label>{t('Environment variable')}<input name="envName" maxLength={80} defaultValue={source.credential?.envName ?? ''} /></label>}
    <button type="submit" className="difm-button" disabled={busy}>{t('Save credential')}</button>
  </form>;
}

function RemoveMcpSource({ ui, source, bridge, busy, run }: { source: McpSourceView; bridge: IntegrationActions; busy: boolean; run: Run } & { ui: ExtensionUi }) {
  const { ConfirmDialog, useT } = ui;
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const remove = () => run(() => bridge.runRemove({ id: source.id }));
  return <>
    <button className="difm-button" type="button" disabled={busy} onClick={source.pluginManaged ? remove : () => setConfirming(true)}>
      {source.pluginManaged ? t('Disconnect plugin account') : t('Move server to Trash')}
    </button>
    <ConfirmDialog open={confirming} title={t('Move “{name}” to Trash?', { name: source.label })}
      confirmLabel={t('Move to Trash')} cancelLabel={t('Cancel')} pending={busy}
      onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); remove(); }} />
  </>;
}

function McpSourceStatus({ ui, source }: { source: McpSourceView } & { ui: ExtensionUi }) {
  const { t, date } = ui.useFormats();
  const { status, failure, verifiedAt } = source;
  return <>
    <p>{source.transport === 'http' ? t('Streamable HTTP') : t('Stdio')} · {t(readiness[status])}</p>
    {status === 'offline' && failure && <McpFailureNote ui={ui} failure={failure} />}
    {source.toolsStale && verifiedAt && <p>{t('Saved tool catalog · Last verified {date}', { date: date(new Date(verifiedAt), { dateStyle: 'medium', timeStyle: 'short' }) })}</p>}
  </>;
}

function McpSource({ ui, source, bridge, busy, run, grantsOnly }: { source: McpSourceView; bridge: IntegrationActions; busy: boolean; run: Run; grantsOnly: boolean } & { ui: ExtensionUi }) {
  const t = ui.useT();
  const { id, label, status, tools } = source;
  return <article className="difm-card difm-mcp-source">
    <h3>{label}</h3>
    <McpSourceStatus ui={ui} source={source} />
    <div className="difm-mcp-actions">
      <button className="difm-button" type="button" disabled={busy || status === 'disabled'} onClick={() => run(() => bridge.runCheck({ id }))}>{t('Check connection')}</button>
      <RemoveMcpSource ui={ui} source={source} bridge={bridge} busy={busy} run={run} />
    </div>
    {!grantsOnly && status !== 'disabled' && !source.pluginOAuth && <McpCredentialForm ui={ui}
      key={JSON.stringify(source.credential)} source={source} bridge={bridge} busy={busy} run={run} />}
    {status === 'ready' && !tools.length && <p>{t('No tools advertised.')}</p>}
    {tools.map(({ name, description, grant, readEligible }) => <label className="difm-mcp-grant" key={name}>
      <span><strong>{name}</strong>{description && <small>{description}</small>}</span>
      <select aria-label={t('Grant for {v1}', { v1: name })} value={grant ?? ''} disabled={busy} onChange={(event) => {
        const mode = event.target.value;
        run(() => bridge.runGrant({ id, tool: name, grant: mode === 'read' || mode === 'write' ? mode : null }));
      }}>
        <option value="">{t('No access')}</option>
        {(readEligible || grant === 'read') && <option value="read" disabled={status !== 'ready'}>{t('Allow read')}</option>}
        <option value="write" disabled={status !== 'ready'}>{t('Allow writes')}</option>
      </select>
    </label>)}
  </article>;
}

const catalogLoadFailure = 'Could not load MCP servers.';

/** Drops the transport's own prefixes so the person reads the message, not the error class. */
function failureText(error: unknown) {
  if (error instanceof SyntaxError) return 'Enter arguments as a JSON array of strings.';
  if (!(error instanceof Error)) return catalogLoadFailure;
  const message = error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '');
  // The browser host sends the code beside the message; the desktop host already writes it into the message.
  const { code } = error as { code?: unknown };
  return typeof code === 'string' && !message.startsWith('[') ? `[${code}] ${message}` : message;
}

function useMcpSources({ bridge }: { bridge: IntegrationActions | undefined }) {
  const [sources, setSources] = useState<readonly McpSourceView[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let current = true;
    void bridge?.list().then((value) => { if (current) setSources(value); }).catch((error: unknown) => {
      if (current && actionableFailure(error)) setNotice(failureText(error));
    });
    return () => { current = false; };
  }, [bridge]);
  const run: Run = (operation) => {
    if (!bridge || busy) return;
    setBusy(true);
    setNotice('');
    void operation().then(() => bridge.list()).then(setSources).catch((error: unknown) => {
      setNotice(failureText(error));
    }).finally(() => setBusy(false));
  };
  return { sources, busy, notice, run };
}

function visibleSources({ sources, grantsOnly }: { sources: readonly McpSourceView[] | undefined; grantsOnly: boolean }) {
  if (!grantsOnly) return sources;
  return sources?.map((source) => ({ ...source, tools: source.tools.filter(({ grant }) => grant !== null) }))
    .filter(({ tools }) => tools.length);
}

function NoMcpSources({ ui, grantsOnly }: { grantsOnly: boolean } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  return <div className="difm-card"><ui.EmptyState title={grantsOnly ? t('No tools are always allowed') : t('No MCP servers configured')}
    hint={grantsOnly ? t('Use External MCP to manage connections and choose which tools to grant.') : undefined} /></div>;
}

function McpCatalogStatus({ ui, loaded, busy, notice, retry }: { loaded: boolean; busy: boolean; notice: string; retry: () => void } & { ui: ExtensionUi }) {
  const t = ui.useT();
  return <>
    {notice && <p role="alert">{t(notice)}</p>}
    {!loaded && notice && <button className="difm-button difm-mcp-retry" type="button" disabled={busy} onClick={retry}>{t('Retry')}</button>}
    {!loaded && !notice && <p role="status">{t('Loading…')}</p>}
    {loaded && busy && <p role="status">{t('Updating MCP connections…')}</p>}
  </>;
}

export function ExternalMcpPanel({ ui, useMcpSourcesHook = useMcpSources, bridge, grantsOnly }: { bridge: IntegrationActions | undefined; grantsOnly: boolean } & { ui: ExtensionUi; useMcpSourcesHook?: typeof useMcpSources }) {
  const { useT } = ui;
  const t = useT();
  const { sources, busy, notice, run } = useMcpSourcesHook({ bridge });
  if (!bridge) return <div className="difm-card"><ui.EmptyState title={t('Open Do It For Me in the desktop app to manage MCP servers')} /></div>;
  const rows = visibleSources({ sources, grantsOnly });
  return <div className="difm-mcp-layout" aria-busy={busy}>
    <McpCatalogStatus ui={ui} loaded={sources !== undefined} busy={busy} notice={notice} retry={() => run(async () => {})} />
    {rows?.length === 0 && <NoMcpSources ui={ui} grantsOnly={grantsOnly} />}
    {rows?.map((source) => <McpSource ui={ui} key={source.id} source={source} bridge={bridge} run={run} busy={busy} grantsOnly={grantsOnly} />)}
    {!grantsOnly && <AddMcpSource ui={ui} bridge={bridge} run={run} busy={busy} />}
  </div>;
}
