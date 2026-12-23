import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { registerSettings } from './app-data-ipc.ts';
import { createAppValues } from './app-values.ts';
import { userCall, type CommandCaller } from './commands/service.ts';

/** A settings service over one database; each `open` is the app starting again. */
function settingsStore(context: TestContext) {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  db.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE navigation (key TEXT PRIMARY KEY, value TEXT);');
  const seen = { changes: 0 };
  const open = () => {
    const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
    registerSettings({ registry, values: createAppValues({ db }), changed: () => { seen.changes++; } });
    return registry;
  };
  return { open, seen };
}

const agent = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;

test('a font changed by the assistant survives reopening the settings service', async (context) => {
  const { open, seen } = settingsStore(context);
  await open().invoke('settings.set', { font: 'geist' }, agent);
  assert.deepEqual(await open().invoke('settings.get', {}, userCall()), { font: 'geist', aiErrorDetails: true, stopOnExit: false, multipleAgents: true });
  assert.equal(seen.changes, 1);
});

test('the agent behavior switches start at their defaults, are saved, and can be undone', async (context) => {
  const { open } = settingsStore(context);
  const registry = open();
  const read = (from = registry) => from.invoke('settings.get', {}, userCall());
  const unset = { aiErrorDetails: true, stopOnExit: false, multipleAgents: true };
  assert.deepEqual(await read(), unset);
  await registry.invoke('settings.set', { stopOnExit: true, multipleAgents: false }, agent);
  assert.deepEqual(await read(open()), { aiErrorDetails: true, stopOnExit: true, multipleAgents: false });
  await registry.undo(agent);
  assert.deepEqual(await read(), unset);
});

test('the assistant is not offered the agent behavior switches before their tab exists', (context) => {
  const commands = settingsStore(context).open().list();
  const set = commands.find(({ id }) => id === 'settings.set');
  const offered = Object.keys(set?.inputSchema.properties ?? {});
  assert.deepEqual(offered.filter((key) => key === 'stopOnExit' || key === 'multipleAgents'), []);
  assert.ok(offered.includes('chatHistoryOpen'));
  for (const { description } of commands) assert.doesNotMatch(description, /stopOnExit|multiple ?agents|close the chat/iu);
});
