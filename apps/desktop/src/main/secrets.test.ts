import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createMcpResponseGuard } from './external-mcp-credentials.ts';
import { createDesktopSecrets } from './composition/bridges/vault-runtime.ts';
import { masterKeyEnv } from '@difm/contracts';

function setup({ env = {} }: { env?: NodeJS.ProcessEnv } = {}) {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-vault-test-'));
  const db = new DatabaseSync(':memory:');
  const secrets = createDesktopSecrets({ db, file: ':memory:', userData, env });
  return { db, secrets, dispose: () => { db.close(); rmSync(userData, { recursive: true }); } };
}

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

void test('bound stdio errors redact even short secret values', async () => {
  const token = 'x!z';
  const session = createMcpResponseGuard().guard({ token, session: {
    listTools: async () => [],
    close: async () => {},
    callTool: async () => { throw new Error(`MCP child exited after echoing ${token}`); },
  } });
  await assert.rejects(session.callTool({ name: 'fixture', arguments: {} }), (error: unknown) =>
    error instanceof Error && error.message.includes('[REDACTED:exact_secret]') && !error.message.includes(token));
});
