import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { createAppValues } from './app-values.ts';
import { userCall, type CommandCaller } from './commands/service.ts';
import { registerLocalAccess } from './local-access.ts';

test('an agent can lock and reopen local access without receiving the bearer token', async (context) => {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  db.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE navigation (key TEXT PRIMARY KEY, value TEXT);');
  const values = createAppValues({ db });
  const agent = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;
  const get = 'settings.local_access.get';
  const set = 'settings.local_access.set';
  const open = { localAccess: 'open' };
  const locked = { localAccess: 'locked' };
  let effective = '';
  const start = () => {
    const registry = new CommandRegistry<CommandCaller>({
      newId: randomUUID, now: Date.now, log: () => {},
      approve: async () => assert.fail('A local-access command requested approval.'),
    });
    registerLocalAccess({ registry, values, changed: () => {},
      host: { mcpToken: 'fixture', update: (mode) => { effective = mode; } } });
    return registry;
  };
  const first = start();
  assert.deepEqual(await first.invoke(get, {}, agent), open);
  assert.deepEqual(await first.invoke(set, locked, agent), locked);
  assert.equal(effective, 'locked');
  values.set({ key: 'localAccess', value: 'open' });
  const next = start();
  assert.deepEqual(await next.invoke(get, {}, agent), locked);
  assert.deepEqual(await next.invoke(get, {}, userCall()), { ...locked, mcpToken: 'fixture' });
  assert.equal(next.describe(get)?.uiOnly, undefined);
  assert.equal(next.describe(set)?.uiOnly, undefined);
  assert.deepEqual(await next.invoke(set, open, agent), open);
  assert.deepEqual(await start().invoke(get, {}, agent), open);
  assert.equal(effective, 'open');
});
