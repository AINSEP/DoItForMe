import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { KeyringPort, SealedSecret, SecretSealerPort } from '@jini-ai/core/contracts/vault';
import { createSqliteMcpOAuthVault } from '../src/adapters/sqlite.js';

const credentials = {
  client: { clientId: 'client-1', authMethod: 'none' as const },
  tokenEndpoint: 'https://auth.example.com/token',
  tokens: { accessToken: 'access-1', expiresAt: '2026-01-01T00:00:00+00:00', refreshToken: null, scopes: ['read'], tokenType: 'Bearer' },
};

function setup({ aborted = false }: { aborted?: boolean } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE mcp_oauth_vault (
    binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0)
  ) STRICT;`);
  const keyring = { activeKey: async () => 'active-key' };
  const sealer = {
    seal: async ({ plaintext, aad }: { plaintext: string; aad: unknown }) => ({ plaintext, aad }) as unknown as SealedSecret,
    open: async ({ sealed }: { sealed: SealedSecret }, { aad }: { aad: unknown }) => {
      const value = sealed as unknown as { plaintext: string; aad: unknown };
      assert.deepEqual(value.aad, aad);
      return value.plaintext;
    },
  };
  const controller = new AbortController();
  if (aborted) controller.abort();
  const vault = createSqliteMcpOAuthVault({ db, workspaceId: 'workspace-1',
    sealer: sealer as unknown as SecretSealerPort, keyring: keyring as unknown as Pick<KeyringPort, 'activeKey'> });
  return { db, vault, signal: controller.signal };
}

test('save seals the credentials, inserts revision 1 and reads them back', async () => {
  const { vault, signal } = setup();
  assert.equal(vault.configured({ binding: 'mcp:one' }), false);
  await vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal });
  assert.equal(vault.configured({ binding: 'mcp:one' }), true);
  assert.deepEqual(await vault.read({ binding: 'mcp:one' }), { revision: 1, credentials });
});

test('save compares the revision and refuses a stale writer', async () => {
  const { vault, signal } = setup();
  await vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal });
  await vault.save({ binding: 'mcp:one', expectedRevision: 1, credentials: { ...credentials, tokenEndpoint: 'https://auth.example.com/other' }, signal });
  assert.equal((await vault.read({ binding: 'mcp:one' }))?.revision, 2);
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: 1, credentials, signal }), /changed during the operation/u);
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal }), /changed during the operation/u);
});

test('an aborted signal writes nothing', async () => {
  const { vault, signal } = setup({ aborted: true });
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal }), { name: 'AbortError' });
  assert.equal(vault.configured({ binding: 'mcp:one' }), false);
});

test('invalid credentials are rejected before writing', async () => {
  const { vault, signal } = setup();
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: null, credentials: { ...credentials, tokenEndpoint: 'not a url' }, signal }));
  assert.equal(vault.configured({ binding: 'mcp:one' }), false);
});

test('clear removes the stored binding', async () => {
  const { vault, signal } = setup();
  await vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal });
  vault.clear({ binding: 'mcp:one' });
  assert.equal(vault.configured({ binding: 'mcp:one' }), false);
  assert.equal(await vault.read({ binding: 'mcp:one' }), undefined);
});
