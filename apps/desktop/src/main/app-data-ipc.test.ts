import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { registerSettings } from './app-data-ipc.ts';
import { createAppValues } from './app-values.ts';
import { userCall, type CommandCaller } from './commands/service.ts';

/** A settings service over one database; each `open` is the app starting again. */
function settingsStore(context: TestContext, approve: (request: unknown) => Promise<boolean> = async () => false) {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  db.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE navigation (key TEXT PRIMARY KEY, value TEXT);');
  const seen = { changes: 0 };
  const open = () => {
    const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve });
    registerSettings({ registry, values: createAppValues({ db }), changed: () => { seen.changes++; } });
    return registry;
  };
  return { open, seen };
}

const agent = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;

test('a font changed by the assistant survives reopening the settings service', async (context) => {
  const { open, seen } = settingsStore(context);
  await open().invoke('settings.set', { font: 'geist' }, agent);
  assert.deepEqual(await open().invoke('settings.get', {}, userCall()), { font: 'geist', aiErrorDetails: true, stopOnExit: false });
  assert.equal(seen.changes, 1);
});

test('stop on exit defaults to off, is saved, and can be undone', async (context) => {
  const { open } = settingsStore(context);
  const registry = open();
  const read = (from = registry) => from.invoke('settings.get', {}, userCall());
  const unset = { aiErrorDetails: true, stopOnExit: false };
  assert.deepEqual(await read(), unset);
  await registry.invoke('settings.set', { stopOnExit: true }, agent);
  assert.deepEqual(await read(open()), { aiErrorDetails: true, stopOnExit: true });
  await registry.undo(agent);
  assert.deepEqual(await read(), unset);
});

test('the assistant is offered stop on exit without multiple-agent settings', (context) => {
  const command = settingsStore(context).open().list().find(({ id }) => id === 'settings.set');
  const offered = Object.keys(command?.inputSchema.properties ?? {});
  assert.deepEqual(['stopOnExit', 'multipleAgents'].filter((key) => offered.includes(key)), ['stopOnExit']);
  assert.doesNotMatch(command?.description ?? '', /multiple ?agents/iu);
});

test('no CLI switch is saved until someone changes one, and saving one leaves the others alone', async (context) => {
  const { open } = settingsStore(context);
  const read = () => open().invoke('settings.get', {}, userCall()) as Promise<{ cliAccess?: object }>;
  assert.equal((await read()).cliAccess, undefined);
  await open().invoke('settings.set', { cliAccess: { shell: true } }, userCall());
  await open().invoke('settings.set', { cliAccess: { web: true } }, userCall());
  assert.deepEqual((await read()).cliAccess, { shell: true, web: true });
  await open().invoke('settings.set', { cliAccess: { shell: false } }, userCall());
  assert.deepEqual((await read()).cliAccess, { shell: false, web: true });
});

test('the assistant cannot change CLI access unless the person approves, and undo never puts it back', async (context) => {
  const asked: string[] = [];
  let answer = false;
  const { open } = settingsStore(context, async (request) => { asked.push(JSON.stringify(request)); return answer; });
  const registry = open();
  const read = () => registry.invoke('settings.get', {}, userCall()) as Promise<{ cliAccess?: object }>;
  await assert.rejects(registry.invoke('settings.set', { cliAccess: { shell: true } }, agent));
  assert.equal((await read()).cliAccess, undefined);
  answer = true;
  await registry.invoke('settings.set', { cliAccess: { shell: true } }, agent);
  assert.equal(asked.length, 2);
  assert.match(asked[1] ?? '', /Turn on: Shell\..*without an approval card/u);
  await registry.undo(agent).catch(() => {});
  assert.deepEqual((await read()).cliAccess, { shell: true });
  await registry.invoke('settings.set', { cliAccess: { shell: false }, aiErrorDetails: true }, agent);
  assert.match(asked.at(-1) ?? '', /Turn off: Shell\..*"Allow access"/u);
});
