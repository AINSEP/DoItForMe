import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { loadFastApiKeys } from './fast-api-keys.ts';

test('provider listings isolate keys and saved native and qualified choices survive offline', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE secrets_vault(id TEXT PRIMARY KEY, workspace_id, owner_key, kind, principal_id, binding, provider, updated_at)');
  for (const id of ['openai', 'anthropic', 'google-gemini']) {
    db.prepare("INSERT INTO secrets_vault VALUES (?, 'desktop', 'desktop-api-keys', 'vendor', NULL, NULL, ?, 1)").run(id, id);
  }
  const calls: string[] = [];
  const keys = await loadFastApiKeys({
    db, bundledDir: resolve(import.meta.dirname, '../../../../plugins/agent'),
    secrets: { resolve: async ({ id }) => 'test-' + id },
    list: async (provider, key) => {
      calls.push(provider + '/' + key);
      if (provider === 'anthropic') throw new Error('offline');
      return { ok: true, kind: 'success', latencyMs: 1, models: [{ id: 'sample', label: 'Sample' }, { id: key, label: 'Echo' }] };
    },
  });
  const agent = await keys.engine('anthropic/prior');
  assert.deepEqual(calls.sort(), ['anthropic/test-anthropic', 'google/test-google-gemini', 'openai/test-openai']);
  assert.deepEqual(agent?.models.map(({ id }) => id), ['openai/sample', 'gemini/sample', 'anthropic/prior']);
  assert.deepEqual(await keys.resolve('anthropic/prior'), { protocol: 'anthropic', model: 'prior', apiKey: 'test-anthropic' });
  assert.equal((await keys.resolve('gpt-4.1-mini'))?.protocol, 'openai');
  assert.equal((await keys.resolve('gemini/sample'))?.protocol, 'google');
  assert.equal(await keys.resolve('unknown/sample'), undefined);
  assert.equal(calls.length, 3);
});
