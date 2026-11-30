import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import { CHAT_CHANNELS, type ChatEvent } from '../contracts/bridge.ts';
import { registerChatIpc } from './chat-ipc.ts';

type Handler = (event: unknown, input?: unknown) => Promise<unknown>;
type Emit = (event: RunProtocolEvent) => void;

function setup({ refuseStream = false, replayEnd = false } = {}) {
  const handlers = new Map<string, Handler>();
  const frame = { url: 'file:///ok', parent: null, detached: false };
  const pushed: { channel: string; message: ChatEvent }[] = [];
  const sender = {
    mainFrame: frame, isDestroyed: () => false, once: () => {}, removeListener: () => {},
    send: (channel: string, message: ChatEvent) => pushed.push({ channel, message }),
  };
  const calls = { started: [] as unknown[], canceled: [] as unknown[], saved: [] as unknown[], unsubscribed: 0 };
  let emit: Emit = () => assert.fail('The stream has not been attached.');
  const chat = {
    host: {
      startTurn: async (input: unknown) => { calls.started.push(input); return { runId: 'run-1' }; },
      lifecycle: {
        cancel: async (input: unknown) => { calls.canceled.push(input); },
        stream: async ({ onEvent }: { onEvent: Emit }) => {
          emit = onEvent;
          if (refuseStream) return { kind: 'unknown-run' };
          if (replayEnd) emit(endEvent({}));
          return { kind: 'ok', unsubscribe: () => { calls.unsubscribed++; } };
        },
      },
    },
    conversations: {
      create: () => ({ id: 'chat-1' }),
      saveMessage: ({ message }: { message: unknown }) => { calls.saved.push(message); },
    },
    listAgents: async () => [],
  };
  registerChatIpc({
    ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) } as never,
    ready: Promise.resolve(chat) as never,
    ownContents: () => sender as never,
    isTrustedFrame: ({ frameUrl }) => frameUrl === frame.url,
  });
  return { handlers, frame, sender, calls, pushed, emit: (event: RunProtocolEvent) => emit(event) };
}

function endEvent({ status = 'succeeded' }: { status?: 'succeeded' | 'canceled' }): RunProtocolEvent {
  return { kind: 'end', payload: { status, code: 0 } } as RunProtocolEvent;
}

const startInput = { requestId: 'turn-1', prompt: ' hello ', agentId: 'claude', attachmentPaths: ['/foreign'] };

describe('desktop chat IPC', () => {
  it('rejects missing frames, subframes, foreign pages and even trusted pages in other windows', async () => {
    const { handlers, frame, sender, calls } = setup();
    const invalid = [
      { sender, senderFrame: null },
      { sender, senderFrame: { ...frame, parent: {} } },
      { sender, senderFrame: { ...frame, url: 'https://foreign.example' } },
      { sender: { ...sender }, senderFrame: frame },
    ];
    for (const channel of [CHAT_CHANNELS.start, CHAT_CHANNELS.stop, CHAT_CHANNELS.inventory]) {
      for (const event of invalid) await assert.rejects(handlers.get(channel)!(event, startInput), /untrusted frame/);
    }
    assert.deepEqual(calls.started, []);
  });

  it('forwards parsed deltas once, persists the reply and discards raw output and late events', async () => {
    const { handlers, frame, sender, emit, pushed, calls } = setup();
    const event = { sender, senderFrame: frame };
    assert.deepEqual(await handlers.get(CHAT_CHANNELS.start)!(event, startInput), { runId: 'run-1' });
    assert.deepEqual(calls.started, [{ prompt: 'hello', agentId: 'codex' }]);
    emit({ kind: 'stdout', payload: { chunk: 'hello from codex' } } as RunProtocolEvent);
    for (const delta of ['hello', ' from codex']) {
      emit({ kind: 'agent', payload: { type: 'text_delta', delta } } as RunProtocolEvent);
    }
    emit(endEvent({}));
    emit(endEvent({}));
    assert.deepEqual(pushed, [
      { channel: CHAT_CHANNELS.event, message: { requestId: 'turn-1', kind: 'text', text: 'hello' } },
      { channel: CHAT_CHANNELS.event, message: { requestId: 'turn-1', kind: 'text', text: ' from codex' } },
      { channel: CHAT_CHANNELS.event, message: { requestId: 'turn-1', kind: 'end', status: 'succeeded' } },
    ]);
    await Promise.resolve();
    assert.deepEqual(calls.saved[1], { id: 'run-1', role: 'assistant', content: 'hello from codex', runStatus: 'succeeded', agentId: 'codex' });
    assert.equal(calls.unsubscribed, 1);
  });

  it('allows Stop only for the current run and blocks a second active run', async () => {
    const { handlers, frame, sender, calls, emit } = setup();
    const event = { sender, senderFrame: frame };
    await handlers.get(CHAT_CHANNELS.start)!(event, startInput);
    await assert.rejects(handlers.get(CHAT_CHANNELS.start)!(event, startInput), /previous reply/);
    await handlers.get(CHAT_CHANNELS.stop)!(event, { runId: 'other' });
    assert.equal(calls.canceled.length, 0);
    await handlers.get(CHAT_CHANNELS.stop)!(event, { runId: 'run-1' });
    assert.deepEqual(calls.canceled, [{ runId: 'run-1', reason: 'Stopped by the user.' }]);
    emit(endEvent({ status: 'canceled' }));
    await handlers.get(CHAT_CHANNELS.start)!(event, startInput);
  });

  it('cancels a run when stream attachment fails and releases a replayed terminal subscription', async () => {
    const refused = setup({ refuseStream: true });
    const replayed = setup({ replayEnd: true });
    await assert.rejects(refused.handlers.get(CHAT_CHANNELS.start)!({ sender: refused.sender, senderFrame: refused.frame }, startInput), /subscribe/);
    assert.equal(refused.calls.canceled.length, 1);
    const event = { sender: replayed.sender, senderFrame: replayed.frame };
    await replayed.handlers.get(CHAT_CHANNELS.start)!(event, startInput);
    assert.equal(replayed.calls.unsubscribed, 1);
  });
});
