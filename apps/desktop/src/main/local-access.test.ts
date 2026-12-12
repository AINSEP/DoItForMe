import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { createAppValues } from './app-values.ts';
import { userCall, type CommandCaller } from './commands/service.ts';
import { registerLocalAccess } from './local-access.ts';

test('locking is immediate, disk edits cannot unlock and only a person can approve opening access', async (context) => {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  db.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE navigation (key TEXT PRIMARY KEY, value TEXT);');
  const values = createAppValues({ db });
  const agent = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;
  const get = 'settings.local_access.get';
  const set = 'settings.local_access.set';
  const open = { localAccess: 'open' };
  const locked = { localAccess: 'locked' };
  const prompts: string[] = [];
  let approved = false;
  let effective = '';
  const start = () => {
    const registry = new CommandRegistry<CommandCaller>({
      newId: randomUUID, now: Date.now, log: () => {},
      approve: async ({ command }) => { prompts.push(command); return approved; },
    });
    registerLocalAccess({ registry, values, changed: () => {},
      host: { mcpToken: 'fixture', update: (mode) => { effective = mode; } } });
    return registry;
  };
  const first = start();
  assert.deepEqual(await first.invoke(get, {}, agent), open);
  assert.deepEqual(await first.invoke(set, locked, agent), locked);
  assert.equal(effective, 'locked');
  assert.deepEqual(prompts, []);
  values.set({ key: 'localAccess', value: 'open' });
  const next = start();
  assert.deepEqual(await next.invoke(get, {}, agent), locked);
  assert.deepEqual(await next.invoke(get, {}, userCall()), { ...locked, mcpToken: 'fixture' });
  await assert.rejects(next.invoke(set, open, agent), { status: 'declined' });
  assert.deepEqual(prompts, [set]);
  assert.equal(effective, 'locked');
  approved = true;
  assert.deepEqual(await next.invoke(set, open, agent), open);
  assert.deepEqual(prompts, [set, set]);
  assert.deepEqual(await start().invoke(get, {}, agent), open);
  assert.equal(effective, 'open');
});
