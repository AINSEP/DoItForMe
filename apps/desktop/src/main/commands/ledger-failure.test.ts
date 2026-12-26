import { migrateAppStorage } from '../app-storage-migrations.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CommandRegistry, type RunCommandOperation } from '@difm/commands';
import { z } from 'zod';
import { command, createDesktopCommands, type CommandCaller } from './service.ts';

test('a command that applied still succeeds and stays undoable when the ledger cannot record the result', async () => {
  let value = 'before';
  const reported: string[] = [];
  const run: RunCommandOperation = async (operation, work) => {
    try { return await work(); }
    catch (error) { reported.push(operation); throw error; }
  };
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, run, approve: async () => true,
    log: ({ state }) => { if (state === 'applied') throw new Error('database is locked'); },
  });
  registry.register(command({
    id: 'sample.set', description: 'Set the sample value.', risk: 'local-reversible',
    input: z.strictObject({}), output: z.string(),
    inverse: () => () => () => { value = 'before'; },
    apply: () => (value = 'after'),
  }));
  const caller: CommandCaller = { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'turn' };
  assert.equal(await registry.invoke('sample.set', {}, caller), 'after');
  assert.deepEqual(reported, ['commands.record_result']);
  await registry.undo(caller);
  assert.equal(value, 'before');
});

void test('an undo that ran is still reported done when the ledger cannot record it', async () => {
  let value = 'before';
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, approve: async () => true,
    log: ({ state }) => { if (state === 'undone') throw new Error('database is locked'); },
  });
  registry.register(command({
    id: 'sample.set', description: 'Set the sample value.', risk: 'local-reversible',
    input: z.strictObject({}), output: z.string(),
    inverse: () => () => () => { value = 'before'; },
    apply: () => (value = 'after'),
  }));
  const caller: CommandCaller = { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'turn' };
  await registry.invoke('sample.set', {}, caller);
  assert.deepEqual((await registry.undo(caller)).undone, ['sample.set']);
  assert.equal(value, 'before');
});

void test('every ledger write is measured under its command and phase', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const measured: string[] = [];
  await migrateAppStorage({ db, file: ':memory:' });
  const { registry } = createDesktopCommands({ db, changed: () => {},
    measure: (operation, work) => { measured.push(operation); return work(); } });
  registry.register(command({ id: 'sample.read', description: 'Read the sample value.', risk: 'read',
    input: z.strictObject({}), output: z.string(), apply: () => 'value' }));
  await registry.invoke('sample.read', {}, { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'turn' });
  assert.deepEqual(measured, ['sample.read.ledger_started', 'sample.read.ledger_applied']);
});
