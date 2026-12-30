import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askChoiceToolId, choiceUriPrefix } from '@difm/contracts';
import { desktopStartupToolIds } from '@difm/chat';
import { createToolRegistry } from '@jini-ai/core';
import { createToolExecutor } from '@jini-ai/daemon';
import { CUSTOM_CHOICE_VALUE } from '@jini-ai/mcp/tools/ask-choice';
import { canAskDesktopChoice, createDesktopAskChoice } from './desktop-ask-choice.ts';

const interactive = { libraryChatId: 'chat-1', approveInChat: () => {}, liveDocument: () => {} };
const ctx = { executionId: 'call-1', principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: 'run-1' },
  input: { question: 'When should I schedule this?', options: [{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }] } };

test('interactive desktop runs offer the choice registration at startup, not background runs', async () => {
  const { registration } = createDesktopAskChoice(({ runId }) => runId === ctx.run.id ? interactive : null);
  assert.deepEqual(desktopStartupToolIds([registration.descriptor.id]), [askChoiceToolId]);
  assert.equal(await registration.policy.authorize({ ...ctx, tool: registration.descriptor }), 'allow');
  assert.equal(await registration.policy.authorize({ ...ctx, principal: { id: 'other' }, tool: registration.descriptor }), 'deny');
  assert.equal(await registration.policy.authorize({ ...ctx, run: { id: 'another-run' }, tool: registration.descriptor }), 'deny');
  assert.equal(canAskDesktopChoice({ ...interactive, scheduled: true }), false);
  assert.equal(canAskDesktopChoice({ ...interactive, liveDocument: undefined }), false);
});

test('Jini renders two options and a custom input, then returns only the bound operator answer', async () => {
  const choice = createDesktopAskChoice(() => interactive);
  const registry = createToolRegistry({});
  registry.register(choice.registration);
  const executor = createToolExecutor({ registry });
  for (const [answer, expected] of [
    [{ choice: 'tomorrow', customAnswer: '' }, { choice: 'tomorrow' }],
    [{ choice: CUSTOM_CHOICE_VALUE, customAnswer: '  Next Monday  ' }, { freeText: 'Next Monday' }],
    [{ __dismissed: true }, { reason: 'cancelled' }],
    [{ choice: 'not-offered' }, { reason: 'invalid-answer' }],
  ] as const) {
    let show!: (resource: { uri: string; text: string }) => void;
    const shown = new Promise<{ uri: string; text: string }>((resolve) => { show = resolve; });
    const signal = AbortSignal.timeout(2_000);
    const result = executor.execute({ ...ctx, toolId: askChoiceToolId }, { signal, emitSurface: async ({ channel, payload }) => {
      assert.equal(channel, 'mcp-ui');
      show((payload['resource'] as { resource: { uri: string; text: string } }).resource);
    } });
    const { uri, text } = await Promise.race([shown, result.then(() => { throw new Error('No form was shown.'); })]);
    assert.ok(uri.startsWith(choiceUriPrefix));
    for (const pattern of [/<form\b/u, />Today</u, />Tomorrow</u, />Something else</u, /name="customAnswer"/u]) assert.match(text, pattern);
    const input = { conversationId: interactive.libraryChatId, answer: { __exchangeId: uri.slice(choiceUriPrefix.length), ...answer } };
    assert.throws(() => choice.answer({ ...input, conversationId: 'chat-2' }), /no longer available/u);
    assert.deepEqual(choice.answer(input), { delivered: true });
    const completion = await result;
    assert.equal(completion.status, 'completed', completion.error);
    const { note: _note, ...returned } = completion.output as Record<string, unknown>;
    assert.deepEqual(returned, { submitted: !('reason' in expected), ...expected });
    assert.throws(() => choice.answer(input), /no longer available/u);
  }
});

test('words typed in the message box answer only the card waiting in that chat', async () => {
  const choice = createDesktopAskChoice(() => interactive);
  const registry = createToolRegistry({});
  registry.register(choice.registration);
  const typed = (conversationId: string) => choice.answer({ conversationId, answer: { __typedAnswer: ' Next Monday ' } });
  assert.deepEqual(typed(interactive.libraryChatId), { delivered: false });
  let show!: () => void;
  const shown = new Promise<void>((resolve) => { show = resolve; });
  const result = createToolExecutor({ registry }).execute({ ...ctx, toolId: askChoiceToolId },
    { signal: AbortSignal.timeout(2_000), emitSurface: async () => show() });
  await Promise.race([shown, result.then(() => { throw new Error('No form was shown.'); })]);
  assert.deepEqual(typed('chat-2'), { delivered: false });
  assert.deepEqual(typed(interactive.libraryChatId), { delivered: true });
  const completion = await result;
  assert.equal(completion.status, 'completed', completion.error);
  assert.equal((completion.output as { freeText?: string }).freeText, 'Next Monday');
  assert.deepEqual(typed(interactive.libraryChatId), { delivered: false });
});

test('the model-facing question schema does not offer unsupported question actions', () => {
  const { registration } = createDesktopAskChoice(() => interactive);
  for (const schema of [registration.descriptor.inputSchema, registration.invocationSchema]) {
    assert.ok(typeof schema === 'object' && schema !== null && 'additionalProperties' in schema);
    assert.equal(schema.additionalProperties, false);
    assert.ok('properties' in schema && typeof schema.properties === 'object' && schema.properties !== null);
    assert.ok(!Object.hasOwn(schema.properties, 'actions'));
  }
});

test('a model cannot submit an answer by calling its own tool with a fake ticket', async () => {
  const choice = createDesktopAskChoice(() => interactive);
  await assert.rejects(choice.registration.handler({ ...ctx, signal: new AbortController().signal,
    input: { choice: 'tomorrow', __askChoiceAnswerTicket: 'not-a-human-answer' },
  }, { emitSurface: async () => assert.fail('An answer attempt should not display a card.') }), /Only the user/u);
});
