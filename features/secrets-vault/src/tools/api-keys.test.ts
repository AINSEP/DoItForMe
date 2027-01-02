import assert from 'node:assert/strict';
import test from 'node:test';
import { CommandRefusal, type Caller, type CommandRegistry } from '@difm/commands';
import { bindKeyCommands } from './api-keys.ts';

const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as Caller;

function keyStatus(request: () => Promise<unknown>) {
  const commands = new Map<string, Parameters<CommandRegistry<Caller>['register']>[0]>();
  bindKeyCommands<Caller>({
    registry: { register: (command) => { commands.set(command.info.id, command); } },
    request, open: () => assert.fail('Reading key status must not open the dialog'),
  });
  const command = commands.get('keys.status')!;
  assert.equal(Boolean(command.info.uiOnly), false);
  return async () => (await command.prepare({}, caller).apply()).output;
}

test('key status lists each slot without any part of a saved key', async () => {
  const status = keyStatus(async () => ({ targets: [], rows: [
    { id: 'openai', group: 'providers', label: 'OpenAI', mode: 'key', status: 'invalid', last4: 'z9q7',
      credential: { id: 'cred-1', expectedRevision: 3, last4: 'z9q7' }, fields: [{ name: 'org', label: 'Org' }] },
    { id: 'plugin:mail', group: 'plugins', label: 'Mail', mode: 'oauth', status: 'missing',
      plugin: { id: 'mail', name: 'Mail plugin', enabled: false } },
  ] }));
  assert.deepEqual(await status(), { keys: [
    { id: 'openai', group: 'providers', label: 'OpenAI', mode: 'key', status: 'invalid' },
    { id: 'plugin:mail', group: 'plugins', label: 'Mail', plugin: 'Mail plugin', pluginEnabled: false, mode: 'oauth', status: 'missing' },
  ] });
});

test('a key read that was refused keeps the reason written for the chat', async () => {
  const status = keyStatus(async () => { throw new CommandRefusal('BUSY', 'Finish the open key change first.'); });
  await assert.rejects(status, { code: 'BUSY', message: '[BUSY] Finish the open key change first.' });
});

test('a failed key read does not repeat the underlying error', async () => {
  const status = keyStatus(async () => { throw new Error('provider rejected sk-test-leak'); });
  await assert.rejects(status, { code: 'UNAVAILABLE', message: '[UNAVAILABLE] Could not read API key status. Open the API Keys dialog with ui.open_keys.' });
});
