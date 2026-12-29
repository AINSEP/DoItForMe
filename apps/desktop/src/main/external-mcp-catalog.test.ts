import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { bindMcpCredentials, createExternalMcp, createExternalMcpStore } from '@difm/extensions/adapters';

const source = { id: 'fixture', config: { transport: 'http', url: 'https://example.com/mcp', label: 'Fixture' } } as const;
const tool = (index: number): RemoteToolDescriptor => ({
  name: 'fixture_' + index,
  description: 'Fixture description. '.repeat(25),
  inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false, examples: [{}] },
  annotations: { readOnlyHint: true },
});

function fixture(t: TestContext, initial: RemoteToolDescriptor[]) {
  const db = new DatabaseSync(':memory:');
  const store = createExternalMcpStore({ db });
  store.add(source);
  let tools = initial;
  let closed = 0;
  const mcp = createExternalMcp({ store, connect: async () => ({
    listTools: async () => tools,
    close: async () => { closed += 1; },
    callTool: async () => ({ content: [] }),
  }) });
  t.after(async () => { await mcp.close(); db.close(); });
  return { mcp, store, setTools: (next: RemoteToolDescriptor[]) => { tools = next; }, closed: () => closed };
}

test('external discovery preserves catalog order and full descriptions and reads the advertised access', async (t) => {
  const tools = Array.from({ length: 513 }, (_, index) => tool(index));
  const { mcp } = fixture(t, tools);
  const selected = tools.at(-1);
  assert.ok(selected);
  await mcp.check(source);
  assert.deepEqual(mcp.list()[0]?.tools.map(({ name }) => name), tools.map(({ name }) => name));
  assert.equal(mcp.list()[0]?.tools[0]?.description, tools[0]?.description);
  assert.equal(mcp.catalog(source)?.accessFor(selected), 'read');
  assert.equal(mcp.catalog(source)?.grantFor(selected), null);
  mcp.grant({ ...source, tool: selected.name, grant: 'read' });
  assert.equal(mcp.catalog(source)?.grantFor(selected), 'read');
});

test('external discovery excludes every copy of a duplicate and retains other tools', async (t) => {
  const tools = [tool(0), tool(1), tool(0), tool(2)];
  const { mcp } = fixture(t, tools);
  await mcp.check(source);
  assert.deepEqual(mcp.list()[0]?.tools.map(({ name }) => name), ['fixture_1', 'fixture_2']);
});

test('a rejected catalog refresh closes the session and preserves the saved catalog', async (t) => {
  const { mcp, store, setTools, closed } = fixture(t, [tool(0)]);
  await mcp.check(source);
  const saved = store.catalog(source);
  assert.ok(saved);
  setTools(Array.from({ length: 10_001 }, (_, index) => tool(index)));
  await mcp.check(source);
  assert.equal(mcp.list()[0]?.status, 'offline');
  assert.deepEqual(mcp.list()[0]?.failure, {
    reason: 'catalog-budget', code: 'MCP_CATALOG_BUDGET', message: 'MCP catalog exceeds 10000 tools.',
  });
  assert.equal(mcp.list()[0]?.toolsStale, true);
  assert.deepEqual(store.catalog(source), saved);
  assert.equal(closed(), 2);
});

test('lists the address of an owner-added HTTP server and signs in to it only on request', async (t) => {
  const db = new DatabaseSync(':memory:');
  const store = createExternalMcpStore({ db });
  store.add(source);
  store.add({ id: 'plugin', pluginId: 'bundled', config: { transport: 'http', url: 'https://plugin.example.com/mcp', label: 'Plugin' } });
  const signedIn: string[] = [];
  const mcp = createExternalMcp({ store, connect: async () => ({ listTools: async () => [], close: async () => {}, callTool: async () => ({ content: [] }) }),
    adapter: { authorize: async ({ id }) => { signedIn.push(id); }, bearerFor: () => undefined, forget: () => {}, cancel: () => {},
      requiresWrite: () => false, policy: () => ({}), close: async () => {} } });
  t.after(async () => { await mcp.close(); db.close(); });
  assert.deepEqual(mcp.list().map(({ url }) => url), ['https://example.com/mcp', undefined]);
  await mcp.signIn({ id: source.id });
  assert.deepEqual(signedIn, [source.id]);
  assert.equal(mcp.list()[0]?.status, 'ready');
  await assert.rejects(mcp.signIn({ id: 'plugin' }), /HTTP servers you added/u);
  assert.deepEqual(signedIn, [source.id]);
});

test('the connector list reads existing server and credential records in place', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE secrets_vault (id TEXT PRIMARY KEY) STRICT');
  createExternalMcpStore({ db });
  bindMcpCredentials({ db });
  const { id, config } = source;
  const second = tool(1);
  const verifiedAt = '2026-01-01T00:00:00.000Z';
  db.prepare('INSERT INTO mcp_servers VALUES (?, ?)').run(id, JSON.stringify(config));
  db.prepare('INSERT INTO secrets_vault VALUES (?)').run('fixture-reference');
  db.prepare('INSERT INTO mcp_secret_refs VALUES (?, ?, NULL)').run(id, 'fixture-reference');
  db.prepare('INSERT INTO mcp_tool_catalogs VALUES (?, ?, ?)').run(id, JSON.stringify([tool(0), second]), verifiedAt);
  const fingerprint = createHash('sha256').update(JSON.stringify([second.name, second.inputSchema, second.annotations])).digest('hex');
  db.prepare('INSERT INTO mcp_grants VALUES (?, ?, ?, ?)').run(id, second.name, 'read', fingerprint);

  const mcp = createExternalMcp({
    store: createExternalMcpStore({ db }),
    credentials: bindMcpCredentials({ db }),
    connect: async () => assert.fail('listing saved settings does not reconnect'),
  });
  t.after(() => mcp.close());
  const [saved] = mcp.list();
  assert.equal(mcp.list().length, 1);
  assert.equal(saved?.id, id);
  assert.equal(saved.label, config.label);
  assert.equal(saved.url, config.url);
  assert.deepEqual(saved.credential, { id: 'fixture-reference' });
  assert.equal(saved.verifiedAt, verifiedAt);
  assert.deepEqual(saved.tools.map(({ name, access }) => [name, access]), [[tool(0).name, 'read'], [second.name, 'read']]);
  assert.deepEqual(saved.tools.map(({ name, grant }) => [name, grant]), [[tool(0).name, null], [second.name, 'read']]);
});
