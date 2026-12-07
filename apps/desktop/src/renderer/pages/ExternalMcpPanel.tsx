import { useFormats } from '../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { InstallTabCard, InstallTabOption } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import '@jini-ai/admin/shell/components/InstallTabCard/install-tab-card.css';
import { mcpSourceInput, type ExternalMcpBridge, type McpSourceInput, type McpSourceView } from '../../contracts/external-mcp.ts';
import { readBridge } from '../bridge.ts';
import type { SecretSummary } from '../../contracts/secrets.ts';
import { EmptyState } from '../shared/PageLayout.tsx';

type Operation = () => Promise<void>;
type Run = (operation: Operation) => void;

function addFromForm({ event, bridge, run }: { event: FormEvent<HTMLFormElement>; bridge: ExternalMcpBridge; run: Run }) {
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
    await bridge.add(parsed.data);
    form.reset();
  });
}

function AddMcpSource({ bridge, busy, run }: { bridge: ExternalMcpBridge; busy: boolean; run: Run }) {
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

const readiness = { ready: 'Ready', disabled: 'Plugin disabled', offline: 'Offline', stale: 'Stale', checking: 'Checking', 'sign-in-required': 'Sign-in required' };

function McpCredentialForm({ source, bridge, busy, run }: { source: McpSourceView; bridge: ExternalMcpBridge; busy: boolean; run: Run }) {
  const t = useT();
  const [rows, setRows] = useState<SecretSummary[]>();
  const [error, setError] = useState(false);
  const secrets = readBridge({ win: window })?.secrets;
  useEffect(() => {
    let current = true;
    void secrets?.list().then((value) => { if (current) setRows(value); }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [secrets]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentialId = String(fields.get('credentialId') ?? '') || null;
    const envName = String(fields.get('envName') ?? '') || undefined;
    run(async () => {
      await bridge.credential({ id: source.id, credentialId, envName });
      await bridge.check({ id: source.id });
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

function RemoveMcpSource({ source, bridge, busy, run }: { source: McpSourceView; bridge: ExternalMcpBridge; busy: boolean; run: Run }) {
  const t = useT();
  return <button className="difm-button" type="button" disabled={busy} onClick={() => {
    if (source.pluginManaged || window.confirm(t('Move “{name}” to Trash?', { name: source.label }))) run(() => bridge.remove({ id: source.id }));
  }}>{source.pluginManaged ? t('Disconnect plugin account') : t('Move server to Trash')}</button>;
}

function McpSource({ source, bridge, busy, run, grantsOnly }: { source: McpSourceView; bridge: ExternalMcpBridge; busy: boolean; run: Run; grantsOnly: boolean }) {
  const { t, date } = useFormats();
  const { id, label, status, tools } = source;
  return <article className="difm-card difm-mcp-source">
    <h3>{label}</h3>
    <p>{source.transport === 'http' ? t('Streamable HTTP') : t('Stdio')} · {t(readiness[status])}</p>
    {source.toolsStale && source.verifiedAt && <p>{t('Saved tool catalog · Last verified {date}', { date: date(new Date(source.verifiedAt), { dateStyle: 'medium', timeStyle: 'short' }) })}</p>}
    <div className="difm-mcp-actions">
      <button className="difm-button" type="button" disabled={busy || status === 'disabled'} onClick={() => run(() => bridge.check({ id }))}>{t('Check connection')}</button>
      <RemoveMcpSource source={source} bridge={bridge} busy={busy} run={run} />
    </div>
    {!grantsOnly && status !== 'disabled' && !source.pluginOAuth && <McpCredentialForm
      key={JSON.stringify(source.credential)} source={source} bridge={bridge} busy={busy} run={run} />}
    {status === 'ready' && !tools.length && <p>{t('No tools advertised.')}</p>}
    {tools.map(({ name, description, grant, readEligible }) => <label className="difm-mcp-grant" key={name}>
      <span><strong>{name}</strong>{description && <small>{description}</small>}</span>
      <select aria-label={t('Grant for {v1}', { v1: name })} value={grant ?? ''} disabled={busy} onChange={(event) => {
        const mode = event.target.value;
        run(() => bridge.grant({ id, tool: name, grant: mode === 'read' || mode === 'write' ? mode : null }));
      }}>
        <option value="">{t('No access')}</option>
        {(readEligible || grant === 'read') && <option value="read" disabled={status !== 'ready'}>{t('Allow read')}</option>}
        <option value="write" disabled={status !== 'ready'}>{t('Allow writes')}</option>
      </select>
    </label>)}
  </article>;
}

function useMcpSources({ bridge }: { bridge: ExternalMcpBridge | undefined }) {
  const [sources, setSources] = useState<readonly McpSourceView[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let current = true;
    void bridge?.list().then((value) => { if (current) setSources(value); }).catch(() => {
      if (current) setNotice('Could not load MCP servers.');
    });
    return () => { current = false; };
  }, [bridge]);
  const run: Run = (operation) => {
    if (!bridge || busy) return;
    setBusy(true);
    setNotice('');
    void operation().then(() => bridge.list()).then(setSources).catch((error: unknown) => {
      setNotice(error instanceof SyntaxError ? 'Enter arguments as a JSON array of strings.' : String(error));
    }).finally(() => setBusy(false));
  };
  return { sources, busy, notice, run };
}

function visibleSources({ sources, grantsOnly }: { sources: readonly McpSourceView[] | undefined; grantsOnly: boolean }) {
  if (!grantsOnly) return sources;
  return sources?.map((source) => ({ ...source, tools: source.tools.filter(({ grant }) => grant !== null) }))
    .filter(({ tools }) => tools.length);
}

function NoMcpSources({ grantsOnly }: { grantsOnly: boolean }) {
  const t = useT();
  return <div className="difm-card"><EmptyState title={grantsOnly ? t('No tools are always allowed') : t('No MCP servers configured')}
    hint={grantsOnly ? t('Use External MCP to manage connections and choose which tools to grant.') : undefined} /></div>;
}

export function ExternalMcpPanel({ bridge, grantsOnly }: { bridge: ExternalMcpBridge | undefined; grantsOnly: boolean }) {
  const t = useT();
  const { sources, busy, notice, run } = useMcpSources({ bridge });
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in Electron to manage MCP servers')} /></div>;
  const rows = visibleSources({ sources, grantsOnly });
  return <div className="difm-mcp-layout" aria-busy={busy}>
    {notice && <p role="alert">{t(notice)}</p>}
    {busy && <p role="status">{t('Updating MCP connections…')}</p>}
    {rows?.length === 0 && <NoMcpSources grantsOnly={grantsOnly} />}
    {rows?.map((source) => <McpSource key={source.id} source={source} bridge={bridge} run={run} busy={busy} grantsOnly={grantsOnly} />)}
    {!grantsOnly && <AddMcpSource bridge={bridge} run={run} busy={busy} />}
  </div>;
}
