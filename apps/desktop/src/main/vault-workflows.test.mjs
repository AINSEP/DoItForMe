import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { bindApiKeys } from '@difm/secrets-vault/adapters';
import { bindLoginCommands } from '@difm/secrets-vault/tools';
import { userCall } from './commands/service.ts';
import { createDesktopSecrets } from './composition/bridges/vault-runtime.ts';

const value = 'synthetic-blue-1234';
const replacement = 'synthetic-green-5678';
const signal = new AbortController().signal;

function storage(t) {
  const userData = mkdtempSync(join(tmpdir(), 'vault-'));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  const file = join(userData, 'test.sqlite');
  return () => {
    const db = new DatabaseSync(file);
    t.after(() => { if (db.isOpen) db.close(); });
    const secrets = createDesktopSecrets({ db, file, userData, env: {} });
    const disconnected = [];
    const keys = bindApiKeys({ db, secrets, providers: [],
      packages: { list: () => [{ id: 'sample', name: 'Sample' }], declarations: async () => [] },
      mcp: { externalSources: () => [], disconnectSecret: ({ id }) => disconnected.push(id) },
    });
    return { db, keys, secrets, disconnected };
  };
}

test('custom key inventory remembers compatibility after restart without returning the key', async (t) => {
  const open = storage(t);
  const { db, keys } = open();
  await keys({ action: 'custom', label: 'Calendar', value, worksFor: ['plugin:sample'] });
  db.close();
  const next = open();
  const inventory = await next.keys({ action: 'list' });
  assert.equal(inventory.rows.length, 1);
  assert.deepEqual(inventory.rows[0].worksFor, ['Sample']);
  assert.equal(JSON.stringify(inventory).includes(value), false);
  assert.equal(await next.secrets.resolve({ id: inventory.rows[0].id }), value);
});

test('unknown compatibility selections and cancelled capture leave no custom credentials', async (t) => {
  const { keys, secrets } = storage(t)();
  await assert.rejects(keys({ action: 'custom', label: 'Draft', value, worksFor: ['plugin:missing'] }), /compatibility/u);
  const draft = await keys.captureCustom('Draft', false);
  await assert.rejects(draft.save({ value, signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.deepEqual(await secrets.list(), []);
});

test('pasting a duplicate label creates a separate key while editing rotates and disconnects the original', async (t) => {
  const { keys, secrets, disconnected } = storage(t)();
  const id = await (await keys.captureCustom('Forecast', false)).save({ value, signal });
  const paste = await keys.captureCustom('Forecast', true);
  assert.equal(paste.name, 'Forecast (2)');
  const other = await paste.save({ value: 'synthetic-third-9123', signal });
  assert.notEqual(other, id);
  const edit = await keys.captureCustom('Forecast', false);
  assert.equal(await edit.save({ value: replacement, signal }), id);
  assert.deepEqual(disconnected, [id]);
  assert.equal(await secrets.resolve({ id, expectedRevision: 1 }), undefined);
  assert.equal(await secrets.resolve({ id, expectedRevision: 2 }), replacement);
  assert.equal(await secrets.resolve({ id: other }), 'synthetic-third-9123');
});

test('two simultaneous editors of one key cannot both replace the same revision', async (t) => {
  const { keys, secrets } = storage(t)();
  const id = await (await keys.captureCustom('Notes', false)).save({ value, signal });
  const edits = await Promise.all([keys.captureCustom('Notes', false), keys.captureCustom('Notes', false)]);
  const values = [replacement, 'synthetic-yellow-6789'];
  const outcomes = await Promise.allSettled(edits.map((edit, i) => edit.save({ value: values[i], signal })));
  assert.deepEqual(outcomes.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  assert.equal(await secrets.resolve({ id }), values[outcomes.findIndex(({ status }) => status === 'fulfilled')]);
});

function passwords(t) {
  const { secrets } = storage(t)();
  const registry = new CommandRegistry({ newId: randomUUID, now: Date.now, log() {}, approve: async () => true });
  const close = bindLoginCommands(registry, { vault: secrets.logins, newId: randomUUID, changed() {}, publicLoginText: (text) => text });
  t.after(close);
  return (input) => registry.invoke('logins.manage', input, userCall());
}

const data = { name: 'Atlas', url: 'https://atlas.example.test', extraOrigins: [], username: 'reader', password: value, note: '' };

test('a login change invalidates the previous reveal and delete requests without blocking a later deletion', async (t) => {
  const manage = passwords(t);
  const { id } = await manage({ action: 'write', data });
  const version = { id, expectedRevision: 1 };
  assert.deepEqual(await manage({ action: 'reveal', version }), { password: value });
  await manage({ action: 'write', data: { ...data, version, password: replacement } });
  await assert.rejects(manage({ action: 'reveal', version }), /changed/iu);
  await assert.rejects(manage({ action: 'delete', version }));
  const current = { id, expectedRevision: 2 };
  assert.deepEqual(await manage({ action: 'reveal', version: current }), { password: replacement });
  await manage({ action: 'delete', version: current });
  assert.deepEqual((await manage({ action: 'list' })).rows, []);
});

test('preview writes nothing and concurrent imports with duplicate skipping save one website login', async (t) => {
  const manage = passwords(t);
  const csv = 'name,url,username,password,note\r\nAtlas,https://atlas.example.test,reader,synthetic-csv-1234,';
  const preview = await manage({ action: 'preview', csv });
  assert.equal(preview.rows.length, 1);
  assert.equal(JSON.stringify(preview).includes('synthetic-csv-1234'), false);
  assert.deepEqual((await manage({ action: 'list' })).rows, []);
  const request = { action: 'import', csv, duplicates: 'skip' };
  const results = await Promise.all([manage(request), manage(request)]);
  assert.deepEqual(results, [{ imported: 1, skipped: 0 }, { imported: 0, skipped: 1 }]);
  const listed = await manage({ action: 'list' });
  assert.equal(listed.rows.length, 1);
  assert.equal(JSON.stringify(listed).includes('synthetic-csv-1234'), false);
  assert.match((await manage({ action: 'export' })).csv, /synthetic-csv-1234/u);
});
