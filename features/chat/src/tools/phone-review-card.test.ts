import assert from 'node:assert/strict';
import test from 'node:test';
import type { Command } from '@difm/commands';
import type { ChatCommandCaller } from './command.ts';
import { registerPhoneRunCommands } from './phone-commands.ts';

const id = '00000000-0000-4000-8000-000000000001';

async function card(tool: string, args: string) {
  const commands = new Map<string, Command<ChatCommandCaller>>();
  const review = { id, server: 'Do It For Me', tool, args, state: 'pending', expiresAt: 10 };
  registerPhoneRunCommands({ now: () => 0, navigate: () => {},
    registry: { register: (command) => { commands.set(command.info.id, command); },
      describe: (name) => name === 'mail.send' ? { approvalCopy: { title: 'Send email' } } : null },
    store: { detail: () => ({ title: 'Reply to the club', status: 'running', reviews: [review] }) } as never,
    incoming: { stopRun: () => false, reviews: { isPending: () => true, decide: () => true } } });
  return commands.get('phone.decide')!.prepare({ id, approvalId: id, decision: 'approve' },
    { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' }).approval!();
}

test('the phone review card shows every argument in full on its own labelled line', async () => {
  const body = 'word '.repeat(500) + 'the very last words';
  const shown = await card('mail.send', JSON.stringify({ to: ['a@example.com'], body, password: 'hunter2hunter2' }));
  assert.equal(shown?.detail, 'Reply to the club');
  assert.deepEqual(shown?.rows?.slice(0, 2), [{ label: 'Connection', value: 'Do It For Me' }, { label: 'Action', value: 'Send email' }]);
  const value = (label: string) => shown?.rows?.find((row) => row.label === label)?.value ?? '';
  assert.match(value('to'), /a@example\.com/u);
  assert.equal(value('body'), body);
  assert.doesNotMatch(value('password'), /hunter2/u);
});

test('the phone review card keeps an unknown tool name and shows arguments that are not JSON whole', async () => {
  const shown = await card('search', 'find the newest note');
  assert.deepEqual(shown?.rows?.slice(1), [{ label: 'Action', value: 'search' }, { label: 'Arguments', value: 'find the newest note' }]);
});
