import { useEffect, useState, type FormEvent } from 'react';
import { InstallTabCard, InstallTabOption } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import '@jini-ai/admin/shell/components/InstallTabCard/install-tab-card.css';
import { mcpSourceInput, type ExternalMcpBridge, type McpSourceInput, type McpSourceView } from '../../contracts/external-mcp.ts';
import { readBridge } from '../bridge.ts';
import type { SecretSummary } from '../../contracts/secrets.ts';
import { EmptyState } from './PageLayout.tsx';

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
  const [transport, setTransport] = useState<McpSourceInput['transport']>('http');
  return <InstallTabCard titleId="difm-mcp-add" title="Add MCP server">
    <InstallTabOption>
      <form className="difm-mcp-form" onSubmit={(event) => addFromForm({ event, bridge, run })}>
        <label>Name<input name="name" maxLength={80} required /></label>
        <label>Transport<select aria-label="Transport" name="transport" value={transport} onChange={(event) => setTransport(event.target.value === 'stdio' ? 'stdio' : 'http')}>
          <option value="http">Streamable HTTP</option><option value="stdio">Stdio</option>
        </select></label>
        {transport === 'http'
          ? <label>URL<input name="url" type="url" placeholder="https://example.com/mcp" maxLength={2048} required /></label>
          : <><label>Command<input name="command" maxLength={1024} required /></label>
            <label>Arguments<input name="args" placeholder='["/path/to/server.js"]' /></label>
            <p>Adding a stdio server runs the command on this computer. Use a command you trust.</p></>}
        <p>Assign a saved secret after adding the server.</p>
        <p>For bundled plugins that ask you to sign in, use the connect card in Agent Plugins.</p>
        <button className="difm-button is-primary" disabled={busy} type="submit">Add server</button>
      </form>
    </InstallTabOption>
  </InstallTabCard>;
}

const readiness = { ready: 'Ready', disabled: 'Plugin disabled', offline: 'Offline', stale: 'Stale', checking: 'Checking', 'sign-in-required': 'Sign-in required' };

function McpCredentialForm({ source, bridge, busy, run }: { source: McpSourceView; bridge: ExternalMcpBridge; busy: boolean; run: Run }) {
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
  if (error) return <p role="alert">Could not list saved secrets.</p>;
  if (!rows) return null;
  const stdio = source.transport === 'stdio';
  return <form className="difm-mcp-form" onSubmit={submit}>
    <label>{stdio ? 'Environment secret' : 'Bearer token'}<select name="credentialId" defaultValue={source.credential?.id ?? ''}>
      <option value="">None</option>
      {rows.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
    </select></label>
    {stdio && <label>Environment variable<input name="envName" maxLength={80} defaultValue={source.credential?.envName ?? ''} /></label>}
    <button type="submit" className="difm-button" disabled={busy}>Save credential</button>
  </form>;
}

function RemoveMcpSource({ source, bridge, busy, run }: { source: McpSourceView; bridge: ExternalMcpBridge; busy: boolean; run: Run }) {
  return <button className="difm-button" type="button" disabled={busy} onClick={() => {
    if (source.pluginManaged || window.confirm(`Move “${source.label}” to Trash?`)) run(() => bridge.remove({ id: source.id }));
  }}>{source.pluginManaged ? 'Disconnect plugin account' : 'Move server to Trash'}</button>;
}

function McpSource({ source, bridge, busy, run, grantsOnly }: { source: McpSourceView; bridge: ExternalMcpBridge; busy: boolean; run: Run; grantsOnly: boolean }) {
  const { id, label, status, tools } = source;
  return <article className="difm-card difm-mcp-source">
    <h3>{label}</h3>
    <p>{source.transport === 'http' ? 'Streamable HTTP' : 'Stdio'} · {readiness[status]}</p>
    {source.toolsStale && source.verifiedAt && <p>Saved tool catalog · Last verified {new Date(source.verifiedAt).toLocaleString()}</p>}
    <div className="difm-mcp-actions">
      <button className="difm-button" type="button" disabled={busy || status === 'disabled'} onClick={() => run(() => bridge.check({ id }))}>Check connection</button>
      <RemoveMcpSource source={source} bridge={bridge} busy={busy} run={run} />
    </div>
    {!grantsOnly && status !== 'disabled' && !source.pluginOAuth && <McpCredentialForm
      key={JSON.stringify(source.credential)} source={source} bridge={bridge} busy={busy} run={run} />}
    {status === 'ready' && !tools.length && <p>No tools advertised.</p>}
    {tools.map(({ name, description, grant, readEligible }) => <label className="difm-mcp-grant" key={name}>
      <span><strong>{name}</strong>{description && <small>{description}</small>}</span>
      <select aria-label={`Grant for ${name}`} value={grant ?? ''} disabled={busy} onChange={(event) => {
        const mode = event.target.value;
        run(() => bridge.grant({ id, tool: name, grant: mode === 'read' || mode === 'write' ? mode : null }));
      }}>
        <option value="">No access</option>
        {(readEligible || grant === 'read') && <option value="read" disabled={status !== 'ready'}>Allow read</option>}
        <option value="write" disabled={status !== 'ready'}>Allow writes</option>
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
  return <div className="difm-card"><EmptyState title={grantsOnly ? 'No tools are always allowed' : 'No MCP servers configured'}
    hint={grantsOnly ? 'Use External MCP to manage connections and choose which tools to grant.' : undefined} /></div>;
}

export function ExternalMcpPanel({ bridge, grantsOnly }: { bridge: ExternalMcpBridge | undefined; grantsOnly: boolean }) {
  const { sources, busy, notice, run } = useMcpSources({ bridge });
  if (!bridge) return <div className="difm-card"><EmptyState title="Open Do It For Me in Electron to manage MCP servers" /></div>;
  const rows = visibleSources({ sources, grantsOnly });
  return <div className="difm-mcp-layout" aria-busy={busy}>
    {notice && <p role="alert">{notice}</p>}
    {busy && <p role="status">Updating MCP connections…</p>}
    {rows?.length === 0 && <NoMcpSources grantsOnly={grantsOnly} />}
    {rows?.map((source) => <McpSource key={source.id} source={source} bridge={bridge} run={run} busy={busy} grantsOnly={grantsOnly} />)}
    {!grantsOnly && <AddMcpSource bridge={bridge} run={run} busy={busy} />}
  </div>;
}
