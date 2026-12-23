import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindScheduledEngine } from '../../../../../../features/tasks/src/adapters/schedule/engine.ts';
import { startSelfLearning } from '../../learning/engine.ts';
import { streamChatRun } from './chat-adapters.ts';
import { bindScanVision } from './library-vision.ts';
import { bindIncomingChat } from './messaging-chat.ts';

/** One engine turn that reached its output limit: the run succeeds, but its text is only the start. */
function chatEndingCutOff(text: string) {
  const lifecycle = {
    stream: async ({ onEvent }: { onEvent: (event: never) => void }) => {
      onEvent({ kind: 'agent', payload: { type: 'text_delta', delta: text } } as never);
      onEvent({ kind: 'end', payload: { status: 'succeeded', code: 0, reason: 'output_limit' } } as never);
      return { kind: 'ok' as const, unsubscribe: () => {} };
    },
    waitForTerminal: async () => ({ state: 'succeeded' }), cancel: async () => ({}),
  };
  return { host: { startTurn: async () => ({ runId: 'run' }), lifecycle }, isAgentInstalled: () => true } as never;
}
const page = '{"lines":[[{"text":"first","left":1,"top":1,"right":9,"bottom":9}]]}';

test('a cut-off page of read text is refused, not saved as the whole page', async () => {
  const vision = bindScanVision({ current: () => ({ agentId: 'claude', model: null, reasoning: null }),
    chat: async () => chatEndingCutOff(page), userData: '/unused', report: () => {} });
  const scan = await vision.start({ signal: new AbortController().signal });
  await assert.rejects(scan.recognize({ bytes: new Uint8Array([1]) } as never), /cut off at the output limit.*not saved/u);
});

test('a cut-off channel reply leads with the notice, since the channel shortens its end', async () => {
  const sent: string[] = [];
  const incoming = bindIncomingChat({
    conversations: { create: async () => ({ id: 'chat' }), saveMessage: async () => {}, rename: async () => {}, remove: async () => {} } as never,
    selection: { read: () => null }, chat: async () => chatEndingCutOff('word '.repeat(600)),
  });
  await incoming.receive({ channel: 'Test', text: 'Write it all', signal: new AbortController().signal,
    reply: async (text) => { sent.push(text); return { kind: 'delivered' } as never; } });
  await incoming.drain();
  assert.match(sent[0] ?? '', /^This reply was cut off at its output limit/u);
});

test('learning reviews and scheduled prompts refuse cut-off text', async () => {
  let run: ((input: never) => Promise<unknown>) | undefined;
  const chat = chatEndingCutOff('Half');
  startSelfLearning({ chat: async () => chat, available: () => [], selection: () => null,
    skills: { correct: async () => {}, drain: async () => {} },
    learning: { attachEngine: (engine: { run: typeof run }) => { run = engine.run; }, drain: async () => {} } as never });
  await new Promise((resolve) => { setImmediate(resolve); });
  await assert.rejects(run!({ agentId: 'claude', model: null, reasoning: null, prompt: 'Review.' } as never), /review turn failed/u);
  const scheduled = bindScheduledEngine({ chat: async () => chat, toolProfile: () => 'full' as never, streamChatRun });
  await assert.rejects(scheduled({ prompt: 'Report.', engine: 'claude', context: { scheduleId: 's', signal: new AbortController().signal,
    check: () => {}, record: () => {}, reserve: () => {}, limits: { timeMs: 1000, tokens: 0, costMicros: 0 } } } as never), /cut off at its output limit/u);
});
