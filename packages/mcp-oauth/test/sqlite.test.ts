import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import type { KeyringPort, SealedSecret, SecretSealerPort } from '@jini-ai/core/contracts/vault';
import { createSqliteMcpOAuthVault } from '../src/adapters/sqlite.js';

const credentials = {
  client: { clientId: 'client-1', authMethod: 'none' as const },
  tokenEndpoint: 'https://auth.example.com/token',
  tokens: { accessToken: 'access-1', expiresAt: '2026-01-01T00:00:00+00:00', refreshToken: null, scopes: ['read'], tokenType: 'Bearer' },
};

const key = { keyId: 'active-key' };
const envelope: SealedSecret = { keyId: key.keyId, ciphertext: 'opaque-1', nonce: 'fixture-nonce', alg: 'fixture' };

function setup(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE mcp_oauth_vault (
    binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0)
  ) STRICT;`);
  const keyring: Pick<KeyringPort, 'activeKey'> = { activeKey: async () => key };
  const sealer: SecretSealerPort = {
    seal: async () => assert.fail('A refused save must not seal anything.'),
    open: async () => assert.fail('A refused save must not open anything.'),
  };
  const vault = createSqliteMcpOAuthVault({ db, workspaceId: 'workspace-1', sealer, keyring });
  return { db, vault, signal: new AbortController().signal };
}

test('save never creates a grant: a first sign-in goes through installGrant', async (t) => {
  const { vault, signal } = setup(t);
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: null, credentials, signal }), /changed during the operation/u);
  assert.equal(vault.configured({ binding: 'mcp:one' }), false);
});

test('invalid credentials are rejected before writing over a saved grant', async (t) => {
  const { db, vault, signal } = setup(t);
  // A grant saved by an earlier release: the only kind that save() still updates.
  db.prepare('INSERT INTO mcp_oauth_vault VALUES (?, ?, 1)').run('mcp:one', JSON.stringify(envelope));
  await assert.rejects(vault.save({ binding: 'mcp:one', expectedRevision: 1, credentials: { ...credentials, tokenEndpoint: 'not a url' }, signal }),
    (error: Error) => !/changed during the operation/u.test(error.message));
  assert.deepEqual({ ...db.prepare('SELECT envelope, revision FROM mcp_oauth_vault WHERE binding = ?').get('mcp:one') },
    { envelope: JSON.stringify(envelope), revision: 1 });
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
