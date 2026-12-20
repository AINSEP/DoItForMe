import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { test, type TestContext } from 'node:test';
import { createSqliteMcpOAuthVault } from '@difm/mcp-oauth/sqlite';
import { AesGcmSecretSealer, FixedRootKeyKeyring } from '@jini-ai/platform/secrets';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';

const workspaceId = 'difm';
const binding = 'stdio:legacy-example';
const credentials = {
  client: { clientId: 'fixture-client', clientSecret: 'fixture-client-secret', authMethod: 'client_secret_post' as const },
  tokenEndpoint: 'https://example.test/token',
  resource: 'https://example.test/mcp',
  tokens: { accessToken: 'fixture-access', refreshToken: 'fixture-refresh', expiresAt: null, scopes: ['read'], tokenType: 'Bearer' },
};

async function legacyVault(t: TestContext, plaintext = JSON.stringify(credentials), open?: AesGcmSecretSealer['open']) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE mcp_oauth_vault (
    binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0)
  ) STRICT;`);
  const keyring = new FixedRootKeyKeyring({
    hex: '12'.repeat(32),
    hkdfSalt: 'ai.difm.desktop/vault/v1',
  });
  const sealer = new AesGcmSecretSealer({ keyring });
  const aad = buildVaultAad({ workspaceId, kind: 'mcp-auth', ownerKey: 'desktop-mcp-oauth', principalId: null, id: binding, binding });
  const sealed = await sealer.seal({ plaintext, key: await keyring.activeKey({}), aad });
  const envelope = JSON.stringify(sealed);
  db.prepare('INSERT INTO mcp_oauth_vault VALUES (?, ?, ?)').run(binding, envelope, 7);
  return { db, envelope, vault: createSqliteMcpOAuthVault({ db, sealer: { seal: sealer.seal.bind(sealer), open: open ?? sealer.open.bind(sealer) }, keyring, workspaceId }) };
}

test('reads a sealed legacy MCP row in place with its client and grant intact', async (t) => {
  const { db, envelope, vault } = await legacyVault(t);
  assert.ok(vault.configured({ binding }));
  const row = await vault.read({ binding });
  assert.equal(row?.revision, 7);
  assert.ok(isDeepStrictEqual(row?.credentials, credentials), 'legacy credentials changed');
  const stored = db.prepare('SELECT envelope, revision FROM mcp_oauth_vault WHERE binding = ?').get(binding);
  assert.equal(stored?.revision, 7);
  assert.ok(stored?.envelope === envelope, 'legacy envelope changed on read');
});

test('rejects a sealed legacy row copied to a different binding', async (t) => {
  const { db, envelope, vault } = await legacyVault(t);
  const otherBinding = 'stdio:other-example';
  db.prepare('INSERT INTO mcp_oauth_vault VALUES (?, ?, ?)').run(otherBinding, envelope, 7);
  await assert.rejects(vault.read({ binding: otherBinding }));
});

test('updates a legacy row with CAS and leaves it alone on stale or cancelled saves', async (t) => {
  const { vault } = await legacyVault(t);
  const signal = new AbortController().signal;
  const next = { ...credentials, tokens: { ...credentials.tokens, accessToken: 'fixture-rotated' } };
  await vault.save({ binding, expectedRevision: 7, credentials: next, signal });
  await assert.rejects(vault.save({ binding, expectedRevision: 7, credentials, signal }), /changed during/);
  await assert.rejects(vault.save({ binding, expectedRevision: 8, credentials, signal: AbortSignal.abort() }), { name: 'AbortError' });
  const row = await vault.read({ binding });
  assert.equal(row?.revision, 8);
  assert.ok(row?.credentials.tokens.accessToken === next.tokens.accessToken, 'saved token was overwritten');
  vault.clear({ binding });
  assert.equal(await vault.read({ binding }), undefined);
});

test('reports malformed sealed legacy payloads without including plaintext in the error', async (t) => {
  const { vault } = await legacyVault(t, 'synthetic-sensitive-invalid-json');
  const sanitized = await vault.read({ binding }).then(() => false, (error: unknown) =>
    error instanceof Error && error.message === 'Stored MCP OAuth credentials could not be read.' && error.cause === undefined);
  assert.ok(sanitized, 'legacy read must reject with a secret-free error');
});

test('reports sealer read failures with a secret-free error', async (t) => {
  const { vault } = await legacyVault(t, undefined, async () => {
    throw new Error('synthetic-sensitive-sealer-error');
  });
  const sanitized = await vault.read({ binding }).then(() => false, (error: unknown) =>
    error instanceof Error && error.message === 'Stored MCP OAuth credentials could not be read.' && error.cause === undefined);
  assert.ok(sanitized, 'sealer read errors must be sanitized');
});
