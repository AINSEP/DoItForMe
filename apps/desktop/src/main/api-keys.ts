import type { FastApiKeys } from './fast-api-keys.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { VaultSummary } from '@jini-ai/core/contracts/vault';
import type { ApiKeyInventory, ApiKeyRequest, ApiKeyRow } from '../contracts/api-keys.ts';
import { pluginKeyDeclarations, providerKeyDeclarations, type KeyDeclaration } from './api-key-declarations.ts';
import { bindApiKeyChecks } from './api-key-status.ts';
import { apiKeysVaultScope } from './desktop-vault.ts';
import { assertBearerToken } from './external-mcp-elicitation.ts';
import type { ExternalMcp } from './external-mcp.ts';
import type { startDesktopMessaging } from './messaging-wiring.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { PluginSecretRefs } from './secret-refs.ts';
import { credentialWorksFor, type DesktopSecrets } from './secrets.ts';

type Ports = { db: DatabaseSync; packages: PluginPackages; secrets: DesktopSecrets; pluginRefs: PluginSecretRefs;
  mcp: ExternalMcp; fastApi: FastApiKeys; messaging: Pick<ReturnType<typeof startDesktopMessaging>, 'request' | 'credential'> };
type Save = Extract<ApiKeyRequest, { action: 'save' }>;
type Remove = Extract<ApiKeyRequest, { action: 'remove' }>;

function reference({ id, revision, last4 }: VaultSummary) {
  return { id, expectedRevision: revision, last4 };
}

function keyRow({ declaration, summaries, mcp, pluginRefs, fastApi }: Pick<Ports, 'mcp' | 'pluginRefs' | 'fastApi'> & {
  declaration: KeyDeclaration; summaries: VaultSummary[];
}) {
  const { provider, server, plugin, target } = declaration;
  if (provider) return summaries.find((row) => row.ownerKey === apiKeysVaultScope.ownerKey && row.provider === provider)
    ?? summaries.find(({ id }) => id === fastApi.legacyIdFor(provider));
  const secretId = server ? mcp.credentialRef({ id: mcp.pluginServerId(server) })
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

function attachPlugin({ mcp, pluginRefs, packages }: Ports, { plugin, target, server }: KeyDeclaration) {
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

async function saveKey(ports: Ports, declaration: KeyDeclaration, input: Save, row: VaultSummary | undefined) {
  const { secrets, mcp, messaging } = ports;
  const { mode, plugin, server } = declaration;
  const value = input.value.trim();
  if (mode === 'channel' && plugin) {
    await messaging.request({ id: plugin.id, action: 'connect', credential: value });
    return;
  }
  if (mode !== 'key') throw new Error('This connection cannot accept an API key.');
  if (server) assertBearerToken({ value });
  const fields = configuredFields(declaration, input.fields);
  assertVersion(row, input.current);
  if (input.current) {
    await secrets.rotate({ ...input.current, value, fields });
    mcp.disconnectSecret(input.current);
    return;
  }
  const label = labelForKey(declaration);
  const worksFor = declaration.provider ? [declaration.provider] : plugin ? [`plugin:${plugin.id}`] : [];
  await secrets.saveKey({ label, value, provider: declaration.provider, fields, worksFor, attach: attachPlugin(ports, declaration) });
}

async function removeKey({ secrets, mcp, messaging }: Ports, declaration: KeyDeclaration, current: Remove['current'], row: VaultSummary | undefined) {
  const { mode, server, plugin } = declaration;
  if (mode === 'oauth' && server) { mcp.remove({ id: mcp.pluginServerId(server) }); return; }
  if (mode === 'channel' && plugin) { await messaging.request({ id: plugin.id, action: 'disconnect' }); return; }
  assertVersion(row, current);
  if (!current) return;
  const users = mcp.list().filter(({ credential }) => credential?.id === current.id);
  if (await secrets.delete(current)) for (const user of users) mcp.disconnectServer(user);
}

function oauthStatus(mcp: ExternalMcp, server: KeyDeclaration['server']) {
  if (!server) return 'unavailable';
  const id = mcp.pluginServerId(server);
  if (!mcp.oauthConfigured({ id })) return 'missing';
  return mcp.list().find((source) => source.id === id)?.status === 'sign-in-required' ? 'invalid' : 'connected';
}

function readRow(ports: Ports, declaration: KeyDeclaration, summaries: VaultSummary[], checks: ReturnType<typeof bindApiKeyChecks>): ApiKeyRow {
  const { provider, target: _target, probe, server, ...view } = declaration;
  if (view.mode === 'none') return { ...view, status: 'noKey' };
  if (view.mode === 'oauth') return { ...view, status: oauthStatus(ports.mcp, server) };
  if (view.mode === 'channel' && view.plugin) {
    const account = ports.messaging.credential({ id: view.plugin.id });
    return { ...view, status: account.connected ? 'connected' : 'missing', last4: account.last4 };
  }
  const row = keyRow({ ...ports, declaration, summaries });
  const preset = provider && ports.fastApi.presetForProvider(provider);
  return { ...view, ...(preset ? { description: preset.modelLabel + ' · Fast (API key)', worksFor: ['Fast (API key)'] } : {}),
    status: checks.status(row), canTest: Boolean(probe), credential: row && reference(row) };
}

function customRows(summaries: VaultSummary[], targets: ApiKeyInventory['targets']): ApiKeyRow[] {
  const labels = new Map(targets.map(({ id, label }) => [id.toLowerCase(), label]));
  return summaries.filter((row) => row.ownerKey === apiKeysVaultScope.ownerKey && !row.provider && row.meta['category'] === 'desktop-custom')
    .map((row) => ({ id: row.id, group: 'custom', label: row.label, mode: 'key', status: 'saved',
      credential: reference(row), worksFor: credentialWorksFor(row).map((id) => labels.get(id) ?? id) }));
}

function listTargets(declarations: readonly KeyDeclaration[], packages: PluginPackages) {
  return [...declarations.filter(({ group, mode }) => group === 'providers' && mode === 'key').map(({ id, label }) => ({ id, label })),
    ...packages.list().map(({ id, name }) => ({ id: `plugin:${id}`, label: name }))];
}

export function bindApiKeys(ports: Ports) {
  const { db, packages, secrets } = ports;
  const checks = bindApiKeyChecks({ db });
  const inventory = async () => {
    const declarations = [...providerKeyDeclarations, ...await pluginKeyDeclarations(packages)];
    const summaries = await secrets.list();
    const targets = listTargets(declarations, packages);
    return { declarations, summaries, targets, custom: customRows(summaries, targets) };
  };
  return async (input: ApiKeyRequest) => {
    const { declarations, summaries, targets, custom } = await inventory();
    if (input.action === 'list') {
      const rows = [...declarations.map((row) => readRow(ports, row, summaries, checks)), ...custom];
      return { rows, targets } satisfies ApiKeyInventory;
    }
    if (input.action === 'custom') {
      const allowed = new Set(targets.map(({ id }) => id));
      if (!input.worksFor.every((id) => allowed.has(id))) throw new Error('Invalid compatibility selection.');
      await secrets.saveKey({ label: input.label, value: input.value, worksFor: input.worksFor, category: 'desktop-custom' });
      return;
    }
    const customRow = custom.find(({ id }) => id === input.target);
    const declaration: KeyDeclaration | undefined = declarations.find(({ id }) => id === input.target) ?? customRow;
    if (!declaration) throw new Error('The credential target is unavailable.');
    const row = customRow ? summaries.find(({ id }) => id === customRow.id) : keyRow({ ...ports, declaration, summaries });
    return applyKeyAction(ports, checks, declaration, row, input);
  };
}

async function applyKeyAction(ports: Ports, checks: ReturnType<typeof bindApiKeyChecks>, declaration: KeyDeclaration,
  row: VaultSummary | undefined, input: Exclude<ApiKeyRequest, { action: 'list' } | { action: 'custom' }>) {
  const { secrets, mcp } = ports;
  if (input.action === 'remove') return removeKey(ports, declaration, input.current, row);
  if (declaration.requiresEnabled && !declaration.plugin?.enabled) {
    throw new Error('Enable the plugin to manage this connection.');
  }
  if (input.action === 'save') return saveKey(ports, declaration, input, row);
  if (input.action === 'connect') return connectOAuth(mcp, declaration);
  assertVersion(row, input);
  if (!row || !declaration.probe) throw new Error('This credential has no test.');
  const value = await secrets.resolve({ id: row.id, expectedRevision: row.revision });
  return value ? checks.test({ row, probe: declaration.probe, value }) : 'unavailable';
}

async function connectOAuth(mcp: ExternalMcp, { mode, server }: KeyDeclaration) {
  if (mode !== 'oauth' || !server) throw new Error('This connection cannot sign in.');
  await mcp.connectPlugin(server);
  if (!mcp.oauthConfigured({ id: mcp.pluginServerId(server) })) throw new Error('Sign-in was incomplete.');
}
