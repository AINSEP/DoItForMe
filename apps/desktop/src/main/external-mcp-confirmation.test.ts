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
  assert.deepEqual(await result, { confirmed: false, result: { cancelled: true, reason: 'stopped' } });
  assert.deepEqual(decisions, ['abandoned']);
});

/** Runs one review and returns what the assistant is told with what the run records. */
async function reviewed(ports: Parameters<typeof bindExternalConfirmation>[0], context = new AbortController()) {
  let decision: string | undefined;
  const result = await bindExternalConfirmation(ports)({ label: 'remote', confirmation: 'Allow this request?' })({
    context: { signal: context.signal, onApprovalStateChange: (state) => { if (!state.pending) decision = state.decision; } }, request });
  return { result, decision };
}
const cancelled = (reason: string) => ({ confirmed: false, result: { cancelled: true, reason } });
const noDialog = async () => { throw new Error('Unexpected native dialog'); };

for (const why of ['declined', 'expired'] as const) {
  test('a chat card that was ' + why + ' says so and records it', async () => {
    const answer = await reviewed({ reviewInWindow: noDialog,
      approve: ({ proposal }) => { proposal.refused?.(why); return Promise.resolve(false); } });
    assert.deepEqual(answer, { result: cancelled(why), decision: why });
  });
}

test('a run stopped while its chat card waits is not a decline', async () => {
  const run = new AbortController();
  const answer = await reviewed({ reviewInWindow: noDialog, approve: async () => { run.abort(); return false; } }, run);
  assert.deepEqual(answer, { result: cancelled('stopped'), decision: 'abandoned' });
});

test('the native dialog tells a Cancel click from a dialog that was never shown', async () => {
  assert.deepEqual(await reviewed({ reviewInWindow: async () => false }), { result: cancelled('declined'), decision: 'declined' });
  assert.deepEqual(await reviewed({ reviewInWindow: async () => undefined }), { result: cancelled('not-shown'), decision: 'abandoned' });
});

test('the card shows every argument outside Details, in full, and a server title cannot pose as Action', async () => {
  let details: { label: string; value: string }[] = [];
  const confirm = bindExternalConfirmation({
    reviewInWindow: async () => false,
    approve: ({ proposal }) => { ({ details } = proposal); return Promise.resolve(false); },
  })({ label: 'remote', confirmation: 'Allow this request?' });
  const body = `first\r\nsecond \u202e ${'x'.repeat(5_000)}`;
  await confirm({ context: { signal: new AbortController().signal, run: { id: 'run' } }, request: {
    remoteName: 'mail.send',
    arguments: { to: ['a@example.com', 'b@example.com'], messageBody: body, action: 'delete', mode: 'all',
      spoof: 'x', options: { apiKey: 'synthetic-secret' } },
    inputSchema: { type: 'object', properties: { mode: { title: 'Notify guests' }, spoof: { title: 'Action' } } },
  } });
  assert.deepEqual(details.slice(0, 2), [{ label: 'Action', value: 'mail.send' }, { label: 'To', value: 'a@example.com, b@example.com' }]);
  const row = (label: string) => details.find((entry) => entry.label === label)?.value;
  assert.equal(row('Message body'), `first\nsecond \\u202e ${'x'.repeat(5_000)}`);
  assert.equal(row('Argument: action'), 'delete');
  assert.equal(row('Argument: spoof'), 'x');
  assert.equal(row('Notify guests (mode)'), 'all');
  assert.doesNotMatch(row('Options') ?? '', /synthetic-secret/);
  assert.equal(details.filter((entry) => entry.label === 'Action').length, 1);
});
