import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createSqliteMcpOAuthVault } from '@difm/mcp-oauth/sqlite';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { AesGcmSecretSealer, FixedRootKeyKeyring } from '@jini-ai/platform/secrets';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import { createExternalMcp, pluginServerId } from '../external-mcp.ts';
import { createExternalMcpStore } from '../external-mcp-store.ts';
import { fingerprintTool } from '../external-mcp-connection.ts';
import { bindBundledStdioOAuth } from './bundled-stdio-oauth.ts';
import { readBundledStdio } from './bundled-stdio.ts';

// The last main commit that shipped the app's own Gmail server.
const previous = 'e9958d3';
const root = resolve(import.meta.dirname, '../../../../..');
const pluginDir = join(root, 'plugins/agent/gmail');
const git = (path: string) => execFileSync('git', ['show', `${previous}:plugins/agent/gmail/${path}`], { cwd: root });
const history = spawnSync('git', ['cat-file', '-e', `${previous}^{commit}`], { cwd: root }).status === 0;
const skip = history ? false : 'needs the full git history (CI test job checks it out)';

function declared(manifest: Buffer) {
  const server = readBundledStdio({ name: 'gmail', id: 'gmail', directory: pluginDir, manifest: JSON.parse(manifest.toString()),
    config: { type: 'stdio', command: 'node', args: ['./server.mjs'] }, files: new Map([['server.mjs', Buffer.alloc(0)]]) });
  assert.ok(server?.config && server.managedStdio);
  return { ...server, config: server.config };
}

function listTools(server: string): RemoteToolDescriptor[] {
  const reply = execFileSync(process.execPath, [server], { encoding: 'utf8',
    input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n' });
  return (JSON.parse(reply) as { result: { tools: RemoteToolDescriptor[] } }).result.tools;
}

function previousTools(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'difm-gmail-previous-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(directory, { recursive: true });
  for (const name of ['server.mjs', 'drafts.mjs', 'gmail.mjs', 'mailbox.mjs', 'mime.mjs']) writeFileSync(join(directory, name), git(name));
  return listTools(join(directory, 'server.mjs'));
}

async function signedIn(db: DatabaseSync, id: string) {
  db.exec('CREATE TABLE mcp_oauth_vault (binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL) STRICT');
  const keyring = new FixedRootKeyKeyring({ hex: '12'.repeat(32), hkdfSalt: 'fixture' });
  const sealer = new AesGcmSecretSealer({ keyring });
  const binding = 'stdio:' + id;
  const aad = buildVaultAad({ workspaceId: 'fixture', kind: 'mcp-auth', ownerKey: 'desktop-mcp-oauth', principalId: null, id: binding, binding });
  const sealed = await sealer.seal({ key: await keyring.activeKey({}), plaintext: JSON.stringify({
    client: { clientId: 'fixture-client', authMethod: 'none' }, tokenEndpoint: 'https://oauth2.googleapis.com/token',
    tokens: { accessToken: 'saved-access', refreshToken: 'saved-refresh', tokenType: 'Bearer', expiresAt: null,
      scopes: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.compose'] },
  }), aad });
  db.prepare('INSERT INTO mcp_oauth_vault VALUES (?, ?, 1)').run(binding, JSON.stringify(sealed));
  return createSqliteMcpOAuthVault({ db, workspaceId: 'fixture', keyring, sealer });
}

test('a signed-in Gmail account stays connected across the switch', { skip }, async (t) => {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  t.after(() => db.close());
  const id = pluginServerId({ pluginId: 'gmail', server: 'gmail' });
  const vault = await signedIn(db, id);
  const oauth = bindBundledStdioOAuth({ vault,
    openBrowser: async () => assert.fail('the saved sign-in must be enough'),
    secrets: { list: async () => assert.fail('no client lookup'), resolve: async () => assert.fail('no secret lookup') },
    // Metadata discovery is optional; no request may carry the saved grant anywhere else.
    fetch: async () => Response.json({ issuer: 'https://accounts.google.com', token_endpoint: 'https://oauth2.googleapis.com/token' }),
  });
  t.after(() => oauth.close());
  const forgotten: string[] = [];
  const store = createExternalMcpStore({ db });
  const mcp = createExternalMcp({ store, connect: async () => assert.fail('no connection is opened'), pluginEnabled: () => true,
    adapter: { authorize: async () => assert.fail('no new sign-in'), bearerFor: () => undefined, forget: ({ id }) => { forgotten.push(id); },
      cancel: () => {}, requiresWrite: () => false, policy: () => undefined, close: async () => {} } });

  const before = declared(git('plugin.json'));
  const after = declared(readFileSync(join(pluginDir, 'plugin.json')));
  assert.deepEqual(after.config, before.config);
  assert.deepEqual(after.managedStdio!.oauth, before.managedStdio!.oauth);
  store.add({ id, pluginId: 'gmail', config: before.config, managedStdio: before.managedStdio });
  const oldTools = previousTools(t);
  for (const tool of oldTools) store.setGrant({ id, tool: tool.name, grant: 'write', fingerprint: fingerprintTool({ tool }) });

  mcp.reconcilePlugin({ id: 'gmail', servers: [after] });

  assert.deepEqual(forgotten, []);
  const [source] = store.list();
  assert.ok(source?.managedStdio);
  assert.equal(source.id, id);
  assert.deepEqual(source.managedStdio.externalRiskTools, ['mail.send_draft', 'mail.delete_draft']);
  assert.equal(await oauth.bearer({ ...source, managedStdio: source.managedStdio }), 'saved-access');

  // Saved permissions hold for tools whose arguments did not change; the draft tools ask to be allowed again.
  const current = new Map(listTools(join(pluginDir, 'server.mjs')).map((tool) => [tool.name, fingerprintTool({ tool })]));
  const kept = oldTools.filter((tool) => current.get(tool.name) === store.grants({ id }).get(tool.name)?.fingerprint).map(({ name }) => name);
  assert.deepEqual(kept, ['mail.search', 'mail.list_unread', 'mail.read_thread']);
});
