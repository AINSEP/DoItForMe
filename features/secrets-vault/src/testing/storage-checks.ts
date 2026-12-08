import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { masterKeyEnv } from '@difm/contracts';
import type { createDesktopSecrets } from '../adapters/secrets.ts';

type VaultStorageHost = (input: { db: DatabaseSync; file: string; userData: string; env: NodeJS.ProcessEnv }) =>
  ReturnType<typeof createDesktopSecrets>;

function bindFixture(createSecrets: VaultStorageHost) {
  return ({ env = {} }: { env?: NodeJS.ProcessEnv } = {}) => {
    const userData = mkdtempSync(path.join(tmpdir(), 'difm-vault-test-'));
    const db = new DatabaseSync(':memory:');
    const dispose = () => { try { db.close(); } finally { rmSync(userData, { recursive: true }); } };
    try {
      const secrets = createSecrets({ db, file: ':memory:', userData, env });
      return { db, secrets, dispose };
    } catch (error) {
      dispose();
      throw error;
    }
  };
}

/** Register the vault's storage cases with the embedding host's SQLite and redaction wiring. */
export function registerVaultStorageChecks(createSecrets: VaultStorageHost) {
  const setup = bindFixture(createSecrets);
  void test('credential writes enforce revision and seal to the original row', async (t) => {
    const { db, secrets, dispose } = setup();
    t.after(dispose);
    const id = await secrets.create({ label: 'Connection one', value: 'fake-secret-1234' });
    const other = await secrets.create({ label: 'Connection two', value: 'fake-secret-5678' });
    await secrets.rotate({ id, expectedRevision: 1, value: 'fake-secret-9876' });
    await assert.rejects(secrets.rotate({ id, expectedRevision: 1, value: 'fake-stale-1111' }));
    await assert.rejects(secrets.delete({ id, expectedRevision: 1 }));
    assert.ok(await secrets.resolve({ id }) === 'fake-secret-9876');
    db.prepare(`
      UPDATE secrets_vault SET (sealed_ciphertext, sealed_nonce) =
        (SELECT sealed_ciphertext, sealed_nonce FROM secrets_vault WHERE id = ?)
      WHERE id = ?
    `).run(other, id);
    await assert.rejects(secrets.resolve({ id }));
  });

  void test('failed attachment rolls back creation', async (t) => {
    const { secrets, dispose } = setup();
    t.after(dispose);
    await assert.rejects(secrets.create({ label: 'Fixture', value: 'fake-secret-1234',
      attach: () => { throw new Error('Connection was removed.'); },
    }));
    assert.deepEqual(await secrets.list(), []);
  });

  void test('malformed environment override fails closed', async (t) => {
    const { secrets, dispose } = setup({ env: { [masterKeyEnv]: 'a1'.repeat(31) } });
    t.after(dispose);
    await assert.rejects(secrets.create({ label: 'Fixture', value: 'fake-secret-1234' }));
    assert.deepEqual(await secrets.list(), []);
  });
}
