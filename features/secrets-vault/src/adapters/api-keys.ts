import { randomUUID } from 'node:crypto';
import type { FastApiKeys } from './fast-api-keys.ts';
import type { VaultActor } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import type { VaultSummary } from '@jini-ai/core/contracts/vault';
import type { ApiKeyInventory, ApiKeyRequest, ApiKeyRow } from '@difm/contracts';
import { vaultStdioEnvName, type VaultDiagnostics, type VaultMessagingConnection, type VaultPublicProbe } from '@difm/contracts';
import { externalKeyDeclaration, providerKeyDeclarations, type KeyDeclaration, type VaultMcpSource, type VaultMcpServer } from '../core/api-key-declarations.ts';
import { bindApiKeyChecks } from './api-key-status.ts';
import { apiKeysVaultScope } from './desktop-vault.ts';
import type { PluginSecretRefs } from './secret-refs.ts';
import { type DesktopSecrets } from './secrets.ts';
import { credentialWorksFor } from '../core/secret-summary.ts';

import type { ApiKeyProvider } from '../core/api-key-providers.ts';

type Plugin = { id: string; name: string };
type PluginKeys<P extends Plugin> = {
  list(): readonly P[];
  get(input: { id: string }): { root: string };
  declarations(plugins?: readonly P[]): Promise<KeyDeclaration[]>;
};
type KeyMcp = {
  credentialRef(input: { id: string }): string | undefined;
  pluginServerId(input: VaultMcpServer): string;
  stagePluginServer(input: VaultMcpServer): string;
  list(): readonly { id: string; status: string; credential?: { envName?: string } }[];
  catalog(input: { id: string }): { source: { config: VaultMcpSource } } | null;
  attachCredential(input: { id: string; credentialId: string | null; envName?: string }, options?: { onlyIfEmpty?: boolean }): void;
  disconnectSecret(input: { id: string }): void;
  disconnectPlugin(input: { id: string }): void;
  externalSources(): readonly { id: string; config: VaultMcpSource }[];
  oauthStatus(server: VaultMcpServer | undefined): ApiKeyRow['status'];
  disconnectOAuth(server: VaultMcpServer): void;
  connectOAuth(server: VaultMcpServer): Promise<void>;
};
type Ports = {
  db: DatabaseSync; packages: Pick<PluginKeys<Plugin>, 'list' | 'get'>; secrets: Pick<DesktopSecrets, 'list' | 'saveKey' | 'rotate' | 'delete' | 'resolve'>; pluginRefs: PluginSecretRefs;
  mcp: KeyMcp; fastApi: FastApiKeys; messaging: VaultMessagingConnection; report: VaultDiagnostics;
  providers: readonly ApiKeyProvider[]; probePublicHttps: VaultPublicProbe; assertBearerToken(input: { value: string }): void;
};
type Save = Extract<ApiKeyRequest, { action: 'save' }>;
type Remove = Extract<ApiKeyRequest, { action: 'remove' }>;

function reference({ id, revision, last4 }: VaultSummary) {
  return { id, expectedRevision: revision, last4 };
}

function keyRow({ declaration, summaries, mcp, pluginRefs, fastApi }: Pick<Ports, 'mcp' | 'pluginRefs' | 'fastApi'> & {
  declaration: KeyDeclaration; summaries: VaultSummary[];
}) {
  const { provider, server, plugin, target, externalId } = declaration;
  if (provider) return summaries.find((row) => row.ownerKey === apiKeysVaultScope.ownerKey && row.provider === provider)
    ?? summaries.find(({ id }) => id === fastApi.legacyIdFor(provider));
  const secretId = externalId ? mcp.credentialRef({ id: externalId }) : server ? mcp.credentialRef({ id: mcp.pluginServerId(server) })
    : plugin && target ? pluginRefs.get({ pluginId: plugin.id, target }) : undefined;
  return secretId ? summaries.find(({ id }) => id === secretId) : undefined;
}

function assertVersion(row: VaultSummary | undefined, expected: Save['current']) {
  if (!expected && !row) return;
  if (!expected || row?.id !== expected.id || row.revision !== expected.expectedRevision) {
    throw new Error('The credential changed. Open the latest list and try again.');
  }
}

function configuredFields(declaration: KeyDeclaration, values: Save['fields']) {
  return Object.fromEntries((declaration.fields ?? []).map(({ name, required }) => {
    const value = values?.[name]?.trim() ?? '';
    if (required && !value) throw new Error('A credential field is missing.');
    return [name, value];
  }));
}

function attachKey({ mcp, pluginRefs, packages }: Ports, { plugin, target, server }: KeyDeclaration) {
  if (!plugin) return;
  const { root } = packages.get({ id: plugin.id });
  return ({ id }: { id: string }) => {
    if (packages.get({ id: plugin.id }).root !== root) throw new Error('The plugin changed.');
    if (server) {
      const source = mcp.stagePluginServer(server);
      mcp.attachCredential({ id: source, credentialId: id }, { onlyIfEmpty: true });
    } else if (target) pluginRefs.add({ pluginId: plugin.id, target, id });
  };
}

function labelForKey({ plugin, target, server, label }: KeyDeclaration) {
  return plugin ? `${plugin.id} / ${target ?? server?.server}`.slice(0, 120) : label;
}

function usesBearer({ server, externalConfig }: KeyDeclaration) {
  return Boolean(server) || externalConfig?.transport === 'http';
}

async function saveExternalKey({ mcp, secrets }: Ports, { label, externalId, externalConfig }: KeyDeclaration, input: Save, signal?: AbortSignal) {
  const sourceId = externalId!;
  const previous = mcp.list().find(({ id }) => id === sourceId)?.credential;
  const envName = vaultStdioEnvName.parse(
    externalConfig?.transport === 'stdio' ? previous?.envName ?? input.fields?.envName : undefined,
  );
  return secrets.saveKey({ label: `MCP / ${label} (${randomUUID().slice(0, 8)})`, value: input.value, attach: ({ id }) => {
    signal?.throwIfAborted();
    const latest = mcp.catalog({ id: sourceId })?.source;
    if (!latest || JSON.stringify(latest.config) !== JSON.stringify(externalConfig) || mcp.credentialRef({ id: sourceId }) !== input.current?.id) {
      throw new Error('The MCP server or its assigned credential changed.');
    }
    mcp.attachCredential({ id: sourceId, credentialId: id, envName });
  } });
}

async function saveKey(ports: Ports, declaration: KeyDeclaration, input: Save, row: VaultSummary | undefined, signal?: AbortSignal) {
  const { mode, plugin } = declaration;
  const value = input.value.trim();
  signal?.throwIfAborted();
  if (mode === 'channel' && plugin && !signal && !row) {
    await ports.messaging.request({ id: plugin.id, action: 'connect', credential: value });
    return '';
  }
  if (mode !== 'key' && mode !== 'channel') throw new Error('This connection cannot accept an API key.');
  if (usesBearer(declaration)) ports.assertBearerToken({ value });
  assertVersion(row, input.current);
  return writeKey(ports, declaration, { ...input, value }, signal);
}

async function writeKey(ports: Ports, declaration: KeyDeclaration, input: Save, signal?: AbortSignal) {
  if (declaration.externalId) return saveExternalKey(ports, declaration, input, signal);
  const { secrets, mcp } = ports;
  const { plugin, provider } = declaration;
  const { value } = input;
  const fields = configuredFields(declaration, input.fields);
  if (input.current) {
    await secrets.rotate({ ...input.current, value, fields });
    mcp.disconnectSecret(input.current);
    return input.current.id;
  }
  const label = labelForKey(declaration);
  const worksFor = provider ? [provider] : plugin ? [`plugin:${plugin.id}`] : [];
  const attach = attachKey(ports, declaration);
  return secrets.saveKey({ label, value, provider, fields, worksFor, attach: ({ id }) => {
    signal?.throwIfAborted();
    attach?.({ id });
  } });
}

async function removeKey({ secrets, mcp, messaging, pluginRefs }: Ports, declaration: KeyDeclaration, current: Remove['current'], row: VaultSummary | undefined, actor: VaultActor) {
  const { mode, server, plugin, externalId } = declaration;
  if (mode === 'oauth' && server) { mcp.disconnectOAuth(server); return; }
  assertVersion(row, current);
  if (externalId) { mcp.attachCredential({ id: externalId, credentialId: null }); return; }
  if (mode === 'channel' && plugin) await messaging.request({ id: plugin.id, action: 'disconnect' });
  if (!current) return;
  if (!await secrets.delete(current, actor)) return;
  mcp.disconnectSecret(current);
  for (const user of pluginRefs.users(current)) mcp.disconnectPlugin(user);
}

function readChannelRow(ports: Ports, view: Omit<ApiKeyRow, 'status'>, row: VaultSummary | undefined): ApiKeyRow {
  const account = ports.messaging.credential({ id: view.plugin!.id });
  return { ...view, status: account.connected ? 'connected' : row ? 'saved' : 'missing',
    credential: row && reference(row), last4: account.last4 };
}

function fastPresetLabels(ports: Ports, provider: KeyDeclaration['provider']) {
  const preset = provider && ports.fastApi.presetForProvider(provider);
  return preset ? { description: preset.modelLabel + ' · Fast (API key)', worksFor: ['Fast (API key)'] } : {};
}

function readRow(ports: Ports, declaration: KeyDeclaration, summaries: VaultSummary[], checks: ReturnType<typeof bindApiKeyChecks>): ApiKeyRow {
  const { provider, target: _target, externalId: _externalId, externalConfig: _externalConfig, card: _card, credentialAliases: _credentialAliases, probe, server, ...view } = declaration;
  if (view.mode === 'none') return { ...view, status: 'noKey' };
  if (view.mode === 'oauth') return { ...view, status: ports.mcp.oauthStatus(server) };
  const row = keyRow({ ...ports, declaration, summaries });
  if (view.mode === 'channel' && view.plugin) return readChannelRow(ports, view, row);
  return { ...view, ...fastPresetLabels(ports, provider),
    fields: row && _externalConfig?.transport === 'stdio' ? undefined : view.fields,
    status: checks.status(row), canTest: Boolean(probe), credential: row && reference(row) };
}

function customRows(summaries: VaultSummary[], targets: ApiKeyInventory['targets']): ApiKeyRow[] {
  const labels = new Map(targets.map(({ id, label }) => [id.toLowerCase(), label]));
  return summaries.filter((row) => row.ownerKey === apiKeysVaultScope.ownerKey && !row.provider && row.meta['category'] === 'desktop-custom')
    .map((row) => ({ id: row.id, group: 'custom', label: row.label, mode: 'key', status: 'saved',
      credential: reference(row), worksFor: credentialWorksFor(row).map((id) => labels.get(id) ?? id) }));
}

function listTargets(declarations: readonly KeyDeclaration[], packages: Ports['packages']) {
  return [...declarations.filter(({ group, mode }) => group === 'providers' && mode === 'key').map(({ id, label }) => ({ id, label })),
    ...packages.list().map(({ id, name }) => ({ id: `plugin:${id}`, label: name }))];
}

function bindCardCapture(ports: Ports, declarationsFor: () => Promise<KeyDeclaration[]>) {
  const { packages, secrets } = ports;
  return async (declaration: KeyDeclaration) => {
    const row = keyRow({ ...ports, declaration, summaries: await secrets.list() });
    const root = declaration.plugin && packages.get(declaration.plugin).root;
    const current = row ? reference(row) : null;
    return { current, save: async ({ value, fields, signal }: {
      value: string; fields: Record<string, string>; signal: AbortSignal;
    }) => {
      const latest = (await declarationsFor()).find(({ id }) => id === declaration.id);
      if (!latest || JSON.stringify(latest) !== JSON.stringify(declaration) ||
        (latest.plugin && packages.get(latest.plugin).root !== root)) throw new Error('The credential target changed.');
      if (latest.requiresEnabled && latest.mode !== 'channel' && !latest.plugin?.enabled) throw new Error('Enable this plugin before connecting.');
      const now = keyRow({ ...ports, declaration: latest, summaries: await secrets.list() });
      return saveKey(ports, latest, { action: 'save', target: latest.id, current, value, fields }, now, signal);
    } };
  };
}

function bindCustomCapture({ secrets, mcp }: Pick<Ports, 'secrets' | 'mcp'>) {
  return async (label: string, pasted: boolean) => {
    const rows = (await secrets.list()).filter(({ ownerKey }) => ownerKey === apiKeysVaultScope.ownerKey);
    const labels = new Set(rows.map((row) => row.label));
    let name = label;
    for (let suffix = 2; pasted && labels.has(name); suffix += 1) name = `${label} (${suffix})`;
    const current = rows.find((row) => row.label === name && row.meta['category'] === 'desktop-custom');
    return { name, current, save: async ({ value, signal }: { value: string; signal: AbortSignal }) => {
      signal.throwIfAborted();
      if (!current) return secrets.saveKey({ label: name, value, category: 'desktop-custom', attach: () => signal.throwIfAborted() });
      await secrets.rotate({ ...reference(current), value });
      mcp.disconnectSecret(current);
      return current.id;
    } };
  };
}

export function bindApiKeys<P extends Plugin>({ packages, ...services }: Omit<Ports, 'packages'> & { packages: PluginKeys<P> }) {
  const { secrets, mcp } = services;
  const ports: Ports = { ...services, packages };
  const checks = bindApiKeyChecks(services);
  const declarationsFor = async (): Promise<KeyDeclaration[]> => [
    ...providerKeyDeclarations(ports.providers), ...await packages.declarations(),
    ...mcp.externalSources().map(externalKeyDeclaration),
  ];
  const inventory = async () => {
    const declarations = await declarationsFor();
    const summaries = await secrets.list();
    const targets = listTargets(declarations, packages);
    return { declarations, summaries, targets, custom: customRows(summaries, targets) };
  };
  const request = async (input: ApiKeyRequest, actor: VaultActor) => {
    const { declarations, summaries, targets, custom } = await inventory();
    if (input.action === 'list') {
      const rows = [...declarations.map((row) => readRow(ports, row, summaries, checks)), ...custom];
      return { rows, targets } satisfies ApiKeyInventory;
    }
    if (input.action === 'custom') {
      const allowed = new Set(targets.map(({ id }) => id));
      if (!input.worksFor.every((id) => allowed.has(id))) throw new Error('Invalid compatibility selection.');
      await secrets.saveKey({ label: input.label, value: input.value, worksFor: input.worksFor, category: 'desktop-custom', redactInChat: input.redactInChat });
      return;
    }
    const customRow = custom.find(({ id }) => id === input.target);
    const declaration: KeyDeclaration | undefined = declarations.find(({ id }) => id === input.target) ?? customRow;
    if (!declaration) throw new Error('The credential target is unavailable.');
    const row = customRow ? summaries.find(({ id }) => id === customRow.id) : keyRow({ ...ports, declaration, summaries });
    return applyKeyAction(ports, checks, declaration, row, input, actor);
  };
  return Object.assign(request, {
    declarations: declarationsFor,
    pluginRows: async (plugins: readonly P[]) => {
      const [declarations, summaries] = await Promise.all([packages.declarations(plugins), secrets.list()]);
      const saved = new Set(summaries.map(({ id }) => id));
      const audioKeys = plugins.flatMap(({ id: pluginId }) => {
        const ref = ports.pluginRefs.get({ pluginId, target: 'audio-api-key' });
        return ref && saved.has(ref) ? [ref] : [];
      });
      return { rows: declarations.map((row) => readRow(ports, row, summaries, checks)), savedKeyIds: new Set(audioKeys) };
    },
    capture: bindCardCapture(ports, declarationsFor),
    captureCustom: bindCustomCapture(ports),
  });
}

async function applyKeyAction(ports: Ports, checks: ReturnType<typeof bindApiKeyChecks>, declaration: KeyDeclaration,
  row: VaultSummary | undefined, input: Exclude<ApiKeyRequest, { action: 'list' } | { action: 'custom' }>, actor: VaultActor) {
  const { secrets } = ports;
  if (input.action === 'remove') return removeKey(ports, declaration, input.current, row, actor);
  if (declaration.requiresEnabled && !declaration.plugin?.enabled) {
    throw new Error('Enable the plugin to manage this connection.');
  }
  if (input.action === 'save') { await saveKey(ports, declaration, input, row); return; }
  if (input.action === 'connect') return connectKey(ports, declaration, row);
  assertVersion(row, input);
  if (!row || !declaration.probe) throw new Error('This credential has no test.');
  const value = await secrets.resolve({ id: row.id, expectedRevision: row.revision });
  return value ? checks.test({ row, probe: declaration.probe, value }) : 'unavailable';
}

async function connectKey({ mcp, messaging, secrets }: Ports, { mode, plugin, server }: KeyDeclaration, row: VaultSummary | undefined) {
  if (mode === 'channel' && plugin && row) {
    const credential = await secrets.resolve({ id: row.id, expectedRevision: row.revision });
    if (!credential) throw new Error('The saved credential changed.');
    await messaging.request({ id: plugin.id, action: 'connect', credential });
    return;
  }
  if (mode !== 'oauth' || !server) throw new Error('This connection cannot sign in.');
  await mcp.connectOAuth(server);
}
