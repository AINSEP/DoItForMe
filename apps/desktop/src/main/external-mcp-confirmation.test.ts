import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindExternalConfirmation } from './composition/bridges/extensions-adapters.ts';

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
  const result = confirm({ context: { signal: context.signal, run: { id: 'run' } }, request });
  assert.ok(proposal);
  assert.equal(proposal.signal, context.signal, 'the card must not carry the approval deadline into the parent lifetime');
  assert.equal(relay, context.signal, 'the relay can still request another review after the card expires');
  decide(true);
  assert.deepEqual(await result, { confirmed: true });
});

test('the native dialog keeps its own deadline and still cancels with the parent', async () => {
  const context = new AbortController();
  const decisions: (string | undefined)[] = [];
  let dialog: AbortSignal | undefined;
  const confirm = bindExternalConfirmation({
    reviewInWindow: async ({ signal }) => {
      dialog = signal;
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
      return true;
    },
  })({ label: 'remote', confirmation: 'Allow this request?' });
  const result = confirm({ context: { signal: context.signal,
    onApprovalStateChange: (state) => { if (!state.pending) decisions.push(state.decision); } }, request });
  assert.ok(dialog);
  assert.notEqual(dialog, context.signal, 'the native dialog must still expire on its own');
  context.abort();
  assert.equal(dialog.aborted, true);
  assert.deepEqual(await result, { confirmed: false, result: { cancelled: true } });
  assert.deepEqual(decisions, ['abandoned']);
});
