import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ApprovalProposal } from '@difm/contracts';
import type { createAgentExecutor } from '@jini-ai/daemon';
import { createAttendedExecutor, createCliApprovals } from '../adapters/chat-cli-approvals.ts';

/** Both ports over one recorded card: `answer` is what the person clicks, undefined when no card could show. */
function approvals(answer: boolean | undefined, restrictedRuns: string[] = []) {
  const cards: ApprovalProposal[] = [];
  const { ports } = createCliApprovals({ restricted: (runId) => restrictedRuns.includes(runId),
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

test('only a run a person can answer for reaches the executor that holds the approval ports', async () => {
  const ran: [runId: string, ports: boolean][] = [];
  const closed: [ports: boolean, chatId: string | undefined][] = [];
  const create = ((_required, options = {}) => {
    const ports = Boolean(options.personalToolApproval && options.nativeDeleteApproval);
    assert.equal(ports, 'personalToolApproval' in options || 'nativeDeleteApproval' in options);
    return { run: async ({ runId }) => { ran.push([runId, ports]); }, closeLiveChats: async (input) => { closed.push([ports, input?.chatId]); } };
  }) as typeof createAgentExecutor;
  const approvalsFor = createCliApprovals({ restricted: (runId) => runId === 'scheduled', ask: async () => true });
  const executor = createAttendedExecutor(approvalsFor, create)({} as Parameters<typeof createAgentExecutor>[0], {});
  const run = (runId: string) => executor.run({ runId, agentId: 'claude', prompt: 'Hello', cwd: '/tmp' },
    { liveChat: { workspaceId: 'work', principalId: 'owner', chatId: 'chat' } });
  await run('typed');
  await run('scheduled');
  assert.deepEqual(ran, [['typed', true], ['scheduled', false]]);
  // Each turn drops the chat process the other executor kept, and closing chats reaches both.
  assert.deepEqual(closed.splice(0), [[false, 'chat'], [true, 'chat']]);
  await executor.closeLiveChats?.({ shutdown: true });
  assert.deepEqual(closed, [[true, undefined], [false, undefined]]);
});

test('a message sent mid-turn reaches the executor that started the run, even after the switches change', async () => {
  const reached: [call: string, runId: string, ports: boolean][] = [];
  const create = ((_required, options = {}) => {
    const ports = Boolean(options.personalToolApproval);
    return { run: async () => {},
      sendUserMessage: async ({ runId }) => { reached.push(['send', runId, ports]); return { kind: 'delivered' }; },
      claimUserMessages: ({ runId }) => { reached.push(['claim', runId, ports]); return []; } };
  }) as typeof createAgentExecutor;
  let switchedOff = false;
  const approvalsFor = createCliApprovals({ restricted: (runId) => switchedOff || runId === 'scheduled', ask: async () => true });
  const executor = createAttendedExecutor(approvalsFor, create)({} as Parameters<typeof createAgentExecutor>[0], {});
  await executor.run({ runId: 'typed', agentId: 'claude', prompt: 'Hello', cwd: '/tmp' });
  await executor.run({ runId: 'scheduled', agentId: 'claude', prompt: 'Hello', cwd: '/tmp' });
  switchedOff = true;
  await executor.sendUserMessage({ runId: 'typed', text: 'Also this.' });
  executor.claimUserMessages({ runId: 'typed', via: 'hook' as Parameters<typeof executor.claimUserMessages>[0]['via'] });
  await executor.sendUserMessage({ runId: 'scheduled', text: 'Also this.' });
  assert.deepEqual(reached, [['send', 'typed', true], ['claim', 'typed', true], ['send', 'scheduled', false]]);
});
