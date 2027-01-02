import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Command } from '@difm/commands';
import { registerEventLinkCommands } from './event-links.ts';

function registered(pending: () => number) {
  const commands = new Map<string, Command<never>>();
  const link = { id: '00000000-0000-4000-8000-000000000000', name: 'Build alerts', targetId: 'to-do', revision: 3, paused: false };
  registerEventLinkCommands({
    registry: { register: (command: Command<never>) => { commands.set(command.info.id, command); } },
    settings: { getLink: () => link, targetName: () => 'To-dos', pendingEvents: pending } as never,
  });
  return { link, commands };
}

void test('the delete card counts the events it removes and no longer matches once that count changes', async () => {
  let count = 2;
  const { link, commands } = registered(() => count);
  const change = commands.get('eventLink.change')!;
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as never;
  const input = { id: link.id, action: 'delete' };
  const card = await change.prepare(input, caller).approval!();
  assert.match(card.detail ?? '', /removed with this link: 2\./u);
  const { freshness } = change.approvalBinding!;
  assert.equal(freshness.kind, 'revision');
  assert.deepEqual(card.rows?.map(({ value }) => value), ['Build alerts', 'To-dos', '2']);
  const before = await freshness.readRevision(caller, JSON.stringify(input));
  count = 3;
  assert.notDeepEqual(await freshness.readRevision(caller, JSON.stringify(input)), before);
  assert.equal(change.prepare({ id: link.id, action: 'end-overlap' }, caller).risk, 'destructive');
  assert.equal(change.requiresRendererApproval, undefined);
});
