import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChatAgUiApprovals } from './chat-ag-ui-approvals.ts';
import { createChatApprovalCards } from './chat-approval-cards.ts';

const waiting = /Another approval is still waiting.*Nobody declined/u;
const proposal = (signal: AbortSignal, refused: (reason: string) => void) => ({
  signal, refused, input: {}, descriptor: { id: 'sample.send', metadata: { title: 'Send', actionVerb: 'Send' } },
});

test('a second card request says one is waiting, without declining it or answering the first', { timeout: 3000 }, async (t) => {
  const cards = createChatApprovalCards();
  const lifetime = new AbortController();
  // A failing assertion must still close the open card, or its timer keeps the test running.
  t.after(() => lifetime.abort());
  const opened: unknown[] = [];
  const turn = { owner: 'app' as const, threadId: 'chat', runId: 'run', messageId: 'reply', lifetime: lifetime.signal,
    terminal: false, approvalOpened: (resource: unknown) => { opened.push(resource); }, approvalClosed: () => {} };
  const refusals: string[] = [];
  const ask = () => cards.ask({ turn, record: () => {}, proposal: proposal(lifetime.signal, (reason) => refusals.push(reason)) });
  // Started together, so neither has a card yet when the other checks.
  const first = ask();
  await assert.rejects(ask(), waiting);
  await assert.rejects(ask(), waiting);
  assert.equal(opened.length, 1);
  assert.ok(cards.pending('chat'));
  assert.deepEqual(refusals, []);
  lifetime.abort();
  assert.equal(await first, false);
});

test('a second interrupted-run request says one is waiting, and only the first stays open', { timeout: 3000 }, async (t) => {
  const approvals = createChatAgUiApprovals();
  const lifetime = new AbortController();
  // A failing assertion must still close the open card, or its timer keeps the test running.
  t.after(() => lifetime.abort());
  let interrupts = 0;
  const turn = { owner: 'other', threadId: 'chat', runId: 'run', segmentId: 'segment', terminal: false, lifetime: lifetime.signal,
    closeMessage: () => {}, beginSegment: () => {}, follow: () => {},
    emit: (event: { type: string }) => { if (event.type === 'RUN_FINISHED') interrupts += 1; } };
  const request = () => approvals.request({ turn: turn as never, title: 'Send', message: 'Send it', detail: '', signal: lifetime.signal });
  const first = request();
  await assert.rejects(request(), waiting);
  assert.equal(interrupts, 1);
  lifetime.abort();
  assert.equal(await first, false);
});
