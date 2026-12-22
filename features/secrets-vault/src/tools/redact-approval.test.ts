import assert from 'node:assert/strict';
import test from 'node:test';
import type { Caller, CommandRegistry } from '@difm/commands';
import { bindSecretCommands, type SecretCommandPorts } from './secrets.ts';

const keyId = '00000000-0000-4000-8000-000000000004';

test('the stop redacting card shows the credential label only', async () => {
  const commands = new Map<string, Parameters<CommandRegistry<Caller>['register']>[0]>();
  let rows = [{ id: keyId, label: 'Weather API key', last4: '9876' }];
  bindSecretCommands<Caller>(
    { register: (command) => { commands.set(command.info.id, command); } },
    {
      secrets: { inventory: async () => rows } as unknown as SecretCommandPorts['secrets'],
      cards: { answer: () => assert.fail('Redaction preview must not answer a credential card') },
    } as SecretCommandPorts,
  );
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as Caller;
  const card = () => commands.get('secrets.set_redact_in_chat')!.prepare({ id: keyId, expectedRevision: 1, on: false }, caller).approval!();
  const preview = await card();
  assert.equal(preview.detail, 'Weather API key');
  assert.ok(!JSON.stringify(preview).includes('9876'));
  rows = [];
  await assert.rejects(async () => card(), /No saved credential has that id\./u);
});
