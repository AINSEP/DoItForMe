import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { MessageBoxOptions } from 'electron';
import type { CommandCaller } from '@difm/contracts';
import { databaseWrites, restoreBeforeOpen } from './database-write.ts';

test('each SQL statement and restore requires review and restores the original rows', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'sql-review-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'app.db');
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE file_folder_labels (folder_id TEXT NOT NULL, label TEXT NOT NULL, PRIMARY KEY(folder_id,label)) STRICT;
    CREATE TABLE fast_api_keys (secret_id TEXT);
    INSERT INTO file_folder_labels VALUES ('a','Trips'), ('b','Trips')`);
  const cards: MessageBoxOptions[] = [];
  const restores: string[] = [];
  let accept = false;
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => assert.fail() });
  for (const item of databaseWrites(file, async (card) => { restores.push(card.descriptor.id); return accept; }, {
    showMessageBox: async (options) => {
      cards.push(options as MessageBoxOptions);
      return { response: Number(accept), checkboxChecked: false };
    },
  })) registry.register(item);
  const signal = new AbortController().signal;
  const caller: CommandCaller = { actor: 'agent', scope: 'chat', origin: 'ai-run', turn: 'run', signal,
    tool: { context: { principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: 'run' }, signal, executionId: 'call', input: {} } } };
  const write = (sql: string) => registry.invoke('sqlite_write', { sql }, caller);
  for (const sql of ['DELETE FROM fast_api_keys', 'DROP TABLE file_folder_labels', 'DELETE FROM file_folder_labels; SELECT 1']) {
    await assert.rejects(write(sql), /SQL|statement/iu);
  }
  assert.equal(cards.length, 0);
  const sql = "UPDATE file_folder_labels SET label='Travel' WHERE label='Trips'";
  assert.match(JSON.stringify(await write(sql)), /cancelled/u);
  assert.equal(cards[0]!.detail!.split('\n')[0], sql);
  assert.equal(cards[0]!.message, 'Rows affected: 2');
  accept = true;
  const { snapshotId } = await write(sql) as { snapshotId: string };
  assert.equal(db.prepare('SELECT label FROM file_folder_labels').get()?.['label'], 'Travel');
  await write("DELETE FROM file_folder_labels WHERE folder_id='a'");
  assert.equal(db.prepare('SELECT count(*) AS n FROM file_folder_labels').get()!['n'], 1);
  await registry.invoke('sqlite_restore_snapshot', { snapshotId }, caller);
  assert.equal(cards.length, 3);
  assert.deepEqual(restores, ['sqlite_restore_snapshot']);
  db.close();
  const result = await restoreBeforeOpen(file, { showMessageBox: async () => ({ response: 1, checkboxChecked: false }) });
  assert.ok(result && 'restored' in result && result.restored === snapshotId);
  const restored = new DatabaseSync(file);
  t.after(() => restored.close());
  assert.equal(restored.prepare("SELECT count(*) AS n FROM file_folder_labels WHERE label='Trips'").get()?.['n'], 2);
});
