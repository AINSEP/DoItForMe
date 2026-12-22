import assert from 'node:assert/strict';
import { it } from 'node:test';
import { interpolate } from '@jini-ai/core/text';
import { retryWith } from '@difm/chat/react';

type Pane = NonNullable<Parameters<typeof retryWith>[0]['pane']['current']>;
const t = (key: string, vars?: Parameters<typeof interpolate>[0]['vars']) => interpolate({ template: key, vars });
const asked = { id: 'ask', role: 'user' as const, content: 'Email the report' };

async function retry(messages: Pane['conversation']['messages']) {
  const sent: { text: string; agentId: unknown; model: unknown; reasoning: unknown }[] = [];
  const pane = { sendBlocker: null, selection: { agentId: 'codex', model: 'test/model', reasoning: 'high' },
    conversation: { isStreaming: false, messages, sendMessage: async (text: string, options: { agentId?: string; context?: { model?: unknown; reasoning?: unknown } }) => {
      sent.push({ text, agentId: options.agentId, model: options.context?.model, reasoning: options.context?.reasoning });
    } } } as unknown as Pane;
  await retryWith({ pane: { current: pane }, submitting: { current: false }, setSending: () => {}, readContext: () => ({}) })({ acted: false, t });
  return sent;
}

it('Retry sends the message again as written, on the selected engine, when nothing ran', async () => {
  assert.deepEqual(await retry([asked, { id: 'reply', role: 'assistant', content: '' }]),
    [{ text: 'Email the report', agentId: 'codex', model: 'test/model', reasoning: 'high' }]);
});

it('Retry after a finished tool reports it instead of asking for it again', async () => {
  const [sent] = await retry([asked, { id: 'reply', role: 'assistant', content: '', events: [
    { kind: 'tool_use', id: '1', name: 'mail_send', input: {} },
    { kind: 'tool_result', toolUseId: '1', content: 'sent', isError: false },
  ] }]);
  assert.notEqual(sent?.text, asked.content);
  assert.match(sent?.text ?? '', /Do not run finished steps again/);
  assert.match(sent?.text ?? '', /Finished steps: mail_send/);
  assert.equal(sent?.agentId, 'codex');
});
