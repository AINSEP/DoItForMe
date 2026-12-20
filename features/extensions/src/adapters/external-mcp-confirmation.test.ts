import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { bindExternalConfirmation } from './external-mcp-confirmation.ts';

const request = { arguments: { id: 'file-1' }, remoteName: 'Remote tools' };

test('a chat card is bound to the parent request, not to the card deadline', async () => {
  const context = new AbortController();
  let proposal: { signal: AbortSignal } | undefined;
  let relay: AbortSignal | undefined;
  let decide: (approved: boolean) => void = () => {};
  const confirm = bindExternalConfirmation({
    reviewInWindow: async () => { throw new Error('The native dialog must not run when a chat card is available.'); },
    approve: ({ signal, proposal: card }) => {
      relay = signal;
      proposal = card;
      return new Promise<boolean>((resolve) => { decide = resolve; });
    },
  })({ label: 'remote', confirmation: 'Allow this request?' });
  const result = confirm({ context: { signal: context.signal, run: { id: 'run' } }, request } as never);
  assert.ok(proposal);
  assert.equal(proposal.signal, context.signal, 'the card must not carry the 90 s deadline into the parent lifetime');
  assert.equal(relay, context.signal, 'the relay can still request another review after the card expires');
  decide(true);
  assert.deepEqual(await result, { confirmed: true });
});

test('the native dialog keeps its own deadline and still cancels with the parent', async () => {
  const context = new AbortController();
  const decisions: string[] = [];
  let dialog: AbortSignal | undefined;
  const confirm = bindExternalConfirmation({
    reviewInWindow: async ({ signal }) => {
      dialog = signal;
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
      return true;
    },
  })({ label: 'remote', confirmation: 'Allow this request?' });
  const result = confirm({ context: { signal: context.signal,
    onApprovalStateChange: (state) => { if (!state.pending) decisions.push(state.decision); } }, request } as never);
  assert.ok(dialog);
  assert.notEqual(dialog, context.signal, 'the native dialog must still expire on its own');
  context.abort();
  assert.equal(dialog.aborted, true);
  assert.deepEqual(await result, { confirmed: false, result: { cancelled: true } });
  assert.deepEqual(decisions, ['abandoned']);
});

function useReviewClock({ mock }: TestContext) {
  mock.timers.enable({ apis: ['setTimeout'] });
  mock.method(AbortSignal, 'timeout', (delay: number) => {
    const deadline = new AbortController();
    setTimeout(() => deadline.abort(), delay);
    return deadline.signal;
  });
}

test('A03 records the chat review decision', async (testContext) => {
  useReviewClock(testContext);
  const parent = new AbortController();
  const decisions: string[] = [];
  const firstReview = AbortSignal.timeout(90_000);
  const retry = Promise.withResolvers<void>();
  const secondReview = Promise.withResolvers<boolean>();
  const confirm = bindExternalConfirmation({
    reviewInWindow: async () => assert.fail('Expected a chat review.'),
    approve: async ({ signal }) => {
      await retry.promise;
      assert.equal(firstReview.aborted, true);
      assert.equal(signal.aborted, false);
      const deadline = AbortSignal.timeout(90_000);
      const approved = await secondReview.promise;
      assert.equal(deadline.aborted, false);
      return approved;
    },
  })({ label: 'remote', confirmation: 'Allow this request?' });
  const result = confirm({ context: { signal: parent.signal,
    onApprovalStateChange: (state) => { if (!state.pending) decisions.push(state.decision); } }, request });

  testContext.mock.timers.tick(90_000);
  assert.equal(firstReview.aborted, true);
  retry.resolve();
  secondReview.resolve(false);

  assert.deepEqual(await result, { confirmed: false, result: { cancelled: true } });
  assert.deepEqual(decisions, ['declined']);
});

test('A04 expires native review at its deadline', async (testContext) => {
  useReviewClock(testContext);
  const parent = new AbortController();
  const decisions: string[] = [];
  let dialog: AbortSignal | undefined;
  const confirm = bindExternalConfirmation({
    reviewInWindow: ({ signal }) => {
      dialog = signal;
      return new Promise<boolean>((resolve) => {
        signal.addEventListener('abort', () => resolve(false), { once: true });
      });
    },
  })({ label: 'remote', confirmation: 'Allow this request?' });
  const result = confirm({ context: { signal: parent.signal,
    onApprovalStateChange: (state) => { if (!state.pending) decisions.push(state.decision); } }, request });

  assert.ok(dialog);
  testContext.mock.timers.tick(89_999);
  assert.equal(dialog.aborted, false);
  testContext.mock.timers.tick(1);
  assert.equal(dialog.aborted, true);
  assert.equal(parent.signal.aborted, false);
  assert.deepEqual(await result, { confirmed: false, result: { cancelled: true } });
  assert.deepEqual(decisions, ['expired']);
});
