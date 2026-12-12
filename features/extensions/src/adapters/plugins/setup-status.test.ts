import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ApiKeyRow, InstalledPackage, McpSourceView } from '@difm/contracts';
import { readAgentPackageServers } from './agent-packages.ts';
import { pluginCredentialCards } from './credential-declarations.ts';
import { bindPluginSetup } from './setup-status.ts';

const plugin: InstalledPackage = { id: 'fixture', name: 'Fixture', version: '1.0.0', description: '', family: 'agent',
  enabled: true, files: ['plugin.json', 'mcp.json'], skills: [], mcpServers: [] };
const raw = 'synthetic-private-value';
const key = 'Add the credential in API Keys.';
const signIn = 'Sign in from the plugin’s connection card.';

function servers(headers: Record<string, string>) {
  const manifest = { $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
    mcpServers: { search: { type: 'streamable-http', url: 'https://fixture.invalid/mcp', headers } } };
  const files = new Map([['plugin.json', Buffer.from('{}')], ['mcp.json', Buffer.from(JSON.stringify(manifest))]]);
  return readAgentPackageServers({ id: plugin.id, files });
}

async function setup(mcpServers: InstalledPackage['mcpServers'], rows: ApiKeyRow[], sources: McpSourceView[] = []) {
  const read = bindPluginSetup({ keys: async () => ({ rows, savedKeyIds: new Set() }), health: [],
    pluginRefs: { get: () => undefined }, controlStore: { get: () => undefined },
    mcp: { list: () => sources, pluginServerId: ({ server }) => server } });
  const issues = (await read([{ ...plugin, mcpServers }])).get(plugin.id);
  assert.ok(issues);
  assert.equal(JSON.stringify(issues).includes(raw), false);
  return issues;
}

test('Tavily-style headers produce a vault-backed server without carrying headers or expanding a key', async () => {
  const imported = servers({ Authorization: 'Bearer ${TAVILY_API_KEY}', 'X-Client-Name': 'fixture' });
  assert.deepEqual(imported, [{ name: 'search', bearer: true, config: { label: 'fixture / search', transport: 'http', url: 'https://fixture.invalid/mcp' } }]);
  const row: ApiKeyRow = { group: 'plugins', id: 'bearer:fixture:search', label: 'Search', plugin, mode: 'key', status: 'missing' };
  const missing = [{ label: row.label, instruction: key }];
  assert.deepEqual(await setup(imported, [row]), missing);
  const saved: ApiKeyRow = { ...row, status: 'saved', credential: { id: 'ref', expectedRevision: 1, last4: raw.slice(-4) } };
  assert.deepEqual(await setup(imported, [saved]), []);
  assert.deepEqual(await setup(imported, [saved], [{ id: 'search', label: 'Search', status: 'sign-in-required', transport: 'http', tools: [] }]), missing);
  assert.deepEqual(await setup(imported, [{ ...saved, status: 'invalid' }]), missing);
  assert.deepEqual(await setup(imported, [row]), missing);
});

test('literal tokens, malformed substitutions and unsupported headers stay unavailable', () => {
  for (const Authorization of [`Bearer ${raw}`, 'Bearer ${BAD KEY}', 'Bearer ${KEY}suffix', 'Basic ${KEY}']) {
    assert.deepEqual(servers({ Authorization }), [{ name: 'search', config: null }]);
  }
  assert.deepEqual(servers({ Authorization: 'Bearer ${KEY}', Cookie: raw }), [{ name: 'search', config: null }]);
});

test('GitHub-style portable cards resolve independently alongside disconnected OAuth and unrelated local entries', async () => {
  const credentialCards = ['api', 'source-control'].map((saveKind, index) => ({ target: `github-${index}`, saveKind,
    category: 'general', title: `Connect GitHub ${index}`, label: 'GitHub', intro: 'Fixture', keyHint: 'Key', baseUrl: 'https://fixture.invalid' }));
  const cards = pluginCredentialCards(JSON.stringify({ extensions: { jini: { credentialCards } } }));
  assert.equal(cards.length, 2);
  const rows = cards.map(({ providerId, title }): ApiKeyRow => ({ group: 'plugins', id: `plugin:fixture:${providerId}`,
    plugin, label: title, mode: 'key', status: 'missing', description: raw }));
  const local = [{ name: 'local', localEntry: 'server.mjs', config: null }];
  const oauth: ApiKeyRow = { group: 'plugins', id: 'oauth:fixture:account', label: 'Account', plugin, mode: 'oauth', status: 'missing' };
  const account = { label: 'Account', instruction: signIn };
  assert.deepEqual(await setup(local, [...rows, oauth]), [...rows.map(({ label }) => ({ label, instruction: key })), account]);
  const saved = rows.map((row): ApiKeyRow => ({ ...row, status: 'saved' }));
  assert.deepEqual(await setup(local, [...saved, { ...oauth, status: 'connected' }]), []);
  assert.deepEqual(await setup(local, [...saved, { ...oauth, status: 'invalid' }]), [account]);
  assert.deepEqual(await setup(local, [...saved, oauth]), [account]);
});

test('an unsupported server owns only its own unavailable sign-in and never hides another account', async () => {
  const unavailable = { label: 'legacy', instruction: 'This server’s connection setup is unavailable in Do It For Me.' };
  const legacy: ApiKeyRow = { group: 'plugins', id: 'oauth:fixture:legacy', label: 'Legacy', plugin, mode: 'oauth', status: 'unavailable' };
  const active: ApiKeyRow = { ...legacy, id: 'oauth:fixture:account', label: 'Account', status: 'missing' };
  const unsupported = [{ name: 'legacy', config: null }];
  assert.deepEqual(await setup(unsupported, [legacy, active]), [{ label: 'Account', instruction: signIn }, unavailable]);
  assert.deepEqual(await setup(unsupported, [legacy, { ...active, status: 'connected' }]), [unavailable]);
  assert.deepEqual(await setup([], [legacy]), [{ ...unavailable, label: 'Legacy' }]);
});
