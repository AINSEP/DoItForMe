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
    loadCatalog: async () => { throw new Error('offline'); },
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
  assert.deepEqual(await keys.resolve('gpt-4.1-mini'), { protocol: 'openai', model: 'gpt-4.1-mini', apiKey: 'test-openai' });
  assert.equal((await keys.resolve('gemini/sample'))?.protocol, 'google');
  assert.equal(await keys.resolve('unknown/sample'), undefined);
  assert.equal(calls.length, 3);
  assert.equal((await keys.resolve())?.protocol, 'openai');
});

test('the picker and unset model use the lowest positive published price across providers', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec("CREATE TABLE secrets_vault(id TEXT PRIMARY KEY, workspace_id, owner_key, kind, principal_id, binding, provider, updated_at)");
  for (const id of ['openai', 'google-gemini']) {
    db.prepare("INSERT INTO secrets_vault VALUES (?, 'desktop', 'desktop-api-keys', 'vendor', NULL, NULL, ?, 1)").run(id, id);
  }
  let reads = 0;
  const keys = await loadFastApiKeys({
    db, bundledDir: resolve(import.meta.dirname, '../../../../plugins/agent'),
    secrets: { resolve: async ({ id }) => 'test-' + id },
    list: async () => ({ ok: true, kind: 'success', latencyMs: 1,
      models: ['unknown', 'zero', 'priced'].map((id) => ({ id, label: id })) }),
    loadCatalog: async () => {
      reads++;
      return { openai: { models: { zero: { cost: { input: 0, output: 0 } }, priced: { cost: { input: 1, output: 9 } } } },
        google: { models: { priced: { cost: { input: 2, output: 3 } } } } };
    },
  });
  assert.equal((await keys.engine())?.models[0]?.id, 'gemini/priced');
  assert.deepEqual(await keys.resolve(), { protocol: 'google', model: 'priced', apiKey: 'test-google-gemini' });
  assert.deepEqual(await keys.resolve('openai/priced'), { protocol: 'openai', model: 'priced', apiKey: 'test-openai' });
  assert.equal(reads, 2);
});
