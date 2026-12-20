import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import type { KeyringPort, SealedSecret, SecretSealerPort } from '@jini-ai/core/contracts/vault';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import { createSqliteMcpOAuthVault } from '../src/adapters/sqlite.js';

const credentials = {
  client: { clientId: 'client-1', authMethod: 'none' as const },
  tokenEndpoint: 'https://auth.example.com/token',
  tokens: { accessToken: 'access-1', expiresAt: '2026-01-01T00:00:00+00:00', refreshToken: null, scopes: ['read'], tokenType: 'Bearer' },
};

const key = { keyId: 'active-key' };
const firstEnvelope: SealedSecret = { keyId: key.keyId, ciphertext: 'opaque-1', nonce: 'fixture-nonce', alg: 'fixture' };

function setup(t: TestContext, { aborted = false }: { aborted?: boolean } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE mcp_oauth_vault (
    binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0)
  ) STRICT;`);
  const keyring: Pick<KeyringPort, 'activeKey'> = { activeKey: async () => key };
  const records = new Map<string, { plaintext: string; aad: string }>();
  const sealer: SecretSealerPort = {
    seal: async ({ plaintext, aad }) => {
      const sealed = { ...firstEnvelope, ciphertext: `opaque-${records.size + 1}` };
      records.set(sealed.ciphertext, { plaintext, aad });
      return sealed;
    },
    open: async ({ sealed }, options) => {
      const record = records.get(sealed.ciphertext);
      assert.ok(record, 'The fixture must open a previously sealed envelope.');
      assert.deepEqual(record.aad, options?.aad);
      return record.plaintext;
    },
  };
  const controller = new AbortController();
  if (aborted) controller.abort();
  const vault = createSqliteMcpOAuthVault({ db, workspaceId: 'workspace-1',
    sealer, keyring });
  return { db, sealer, vault, signal: controller.signal };
}

test('save seals the credentials, inserts revision 1 and reads them back', async (t) => {
  const { db, sealer, vault, signal } = setup(t);
  const seal = t.mock.method(sealer, 'seal');
  const open = t.mock.method(sealer, 'open');
  const binding = 'mcp:one';
  const aad = buildVaultAad({
    workspaceId: 'workspace-1', kind: 'mcp-auth', ownerKey: 'desktop-mcp-oauth', principalId: null, id: binding, binding,
  });
  const openArguments = [{ sealed: firstEnvelope }, { aad }];
  assert.equal(vault.configured({ binding }), false);
  await vault.save({ binding, expectedRevision: null, credentials, signal });
  assert.equal(vault.configured({ binding }), true);
  assert.deepEqual(seal.mock.calls.map(({ arguments: args }) => args), [[{ plaintext: JSON.stringify(credentials), key, aad }]]);
  assert.equal(db.prepare('SELECT envelope FROM mcp_oauth_vault WHERE binding = ?').get(binding)?.envelope, JSON.stringify(firstEnvelope));
  assert.deepEqual(open.mock.calls.map(({ arguments: args }) => args), [openArguments]);

  assert.deepEqual(await vault.read({ binding }), { revision: 1, credentials });
  assert.equal(seal.mock.callCount(), 1);
  assert.deepEqual(open.mock.calls.map(({ arguments: args }) => args), [openArguments, openArguments]);
});

test('save compares the revision and refuses a stale writer', async (t) => {
  const { vault, signal } = setup(t);
  await vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal });
  await vault.save({ binding: 'mcp:one', expectedRevision: 1, credentials: { ...credentials, tokenEndpoint: 'https://auth.example.com/other' }, signal });
  assert.equal((await vault.read({ binding: 'mcp:one' }))?.revision, 2);
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: 1, credentials, signal }), /changed during the operation/u);
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal }), /changed during the operation/u);
});

test('an aborted signal writes nothing', async (t) => {
  const { vault, signal } = setup(t, { aborted: true });
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal }), { name: 'AbortError' });
  assert.equal(vault.configured({ binding: 'mcp:one' }), false);
});

test('invalid credentials are rejected before writing', async (t) => {
  const { vault, signal } = setup(t);
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: null, credentials: { ...credentials, tokenEndpoint: 'not a url' }, signal }));
  assert.equal(vault.configured({ binding: 'mcp:one' }), false);
});

test('clear removes the stored binding', async (t) => {
  const { vault, signal } = setup(t);
  await vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal });
  vault.clear({ binding: 'mcp:one' });
  assert.equal(vault.configured({ binding: 'mcp:one' }), false);
  assert.equal(await vault.read({ binding: 'mcp:one' }), undefined);
});

for (const outcome of ['success', 'assertion failure'] as const) {
  test(`the SQLite fixture closes after ${outcome}`, (t) => {
    const db = setup(t).db;
    t.after(() => {
      try {
        assert.equal(db.isOpen, false, 'The SQLite fixture must close its connection.');
      } finally {
        if (db.isOpen) db.close();
      }
    });
    assert.equal(db.isOpen, true);
    if (outcome === 'assertion failure') {
      assert.throws(() => assert.fail('Forced fixture assertion failure.'), { code: 'ERR_ASSERTION' });
    }
  });
}
