import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { registerSettings } from './app-data-ipc.ts';
import { createAppValues } from './app-values.ts';
import { userCall, type CommandCaller } from './commands/service.ts';

test('a font changed by the assistant survives reopening the settings service', async (context) => {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  db.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE navigation (key TEXT PRIMARY KEY, value TEXT);');
  let changes = 0;
  const open = () => {
    const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
    registerSettings({ registry, values: createAppValues({ db }), changed: () => { changes++; } });
    return registry;
  };
  await open().invoke('settings.set', { font: 'geist' }, { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' });
  assert.deepEqual(await open().invoke('settings.get', {}, userCall()), { font: 'geist', aiErrorDetails: true });
  assert.equal(changes, 1);
});
