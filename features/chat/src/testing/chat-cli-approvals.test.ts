import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ApprovalProposal } from '@difm/contracts';
import { createCliApprovals } from '../adapters/chat-cli-approvals.ts';

/** Both ports over one recorded card: `answer` is what the person clicks, undefined when no card could show. */
function approvals(answer: boolean | undefined, restrictedRuns: string[] = []) {
  const cards: ApprovalProposal[] = [];
  const ports = createCliApprovals({ restricted: (runId) => restrictedRuns.includes(runId),
    ask: async (proposal) => { cards.push(proposal); return answer; } });
  const signal = new AbortController().signal;
  const tool = (turnId: string, toolName: string) => ports.personalToolApproval.approve(
    { callId: 'call', serverName: 'mail', toolName, input: { to: 'someone@example.test' } },
    { conversationId: 'chat', principalId: 'owner', turnId, signal });
  const remove = (turnId: string) => ports.nativeDeleteApproval.requestApproval(
    { mode: 'command', command: 'rm -r notes', cwd: '/tmp/work' } as Parameters<typeof ports.nativeDeleteApproval.requestApproval>[0],
    { turnId, signal } as Parameters<typeof ports.nativeDeleteApproval.requestApproval>[1]);
  return { cards, tool, remove };
}

test('a typed turn asks before sending with a personal tool or deleting, and a refusal refuses', async () => {
  const { cards, tool, remove } = approvals(false);
  assert.equal((await tool('typed', 'list_messages')).approved, true);
  assert.equal(cards.length, 0);
  assert.equal((await tool('typed', 'send_message')).approved, false);
  assert.equal((await remove('typed')).approved, false);
  assert.equal(cards.length, 2);
  assert.deepEqual(cards[1]?.details, [{ label: 'Command', value: 'rm -r notes' }, { label: 'Folder', value: '/tmp/work' }]);
});

test('an approved card lets the call through, and a card that cannot show refuses it', async () => {
  const yes = approvals(true);
  assert.equal((await yes.tool('typed', 'send_message')).approved, true);
  assert.equal((await yes.remove('typed')).approved, true);
  const none = approvals(undefined);
  assert.equal((await none.tool('typed', 'send_message')).approved, false);
  assert.equal((await none.remove('typed')).approved, false);
});

test('a run without CLI access gets no card and is refused whatever would need one', async () => {
  const { cards, tool, remove } = approvals(true, ['scheduled']);
  assert.equal((await tool('scheduled', 'list_messages')).approved, true);
  assert.equal((await tool('scheduled', 'send_message')).approved, false);
  assert.equal((await remove('scheduled')).approved, false);
  assert.equal(cards.length, 0);
});
