import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage } from '@jini-ai/chat';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import { CHAT_CHANNELS, type ChatEvent } from '../contracts/bridge.ts';
import { registerChatIpc } from './chat-ipc.ts';

type Handler = (event: unknown, input?: unknown) => Promise<unknown>;
type Emit = (event: RunProtocolEvent) => void;

function setup({ refuseStream = false, replayEnd = false, past = [] }: {
  refuseStream?: boolean; replayEnd?: boolean; past?: ChatMessage[];
} = {}) {
  const handlers = new Map<string, Handler>();
  const frame = { url: 'file:///ok', parent: null, detached: false };
  const pushed: { channel: string; message: ChatEvent }[] = [];
  const sender = {
    mainFrame: frame, isDestroyed: () => false, once: () => {}, removeListener: () => {},
    send: (channel: string, message: ChatEvent) => pushed.push({ channel, message }),
  };
  const calls = { started: [] as unknown[], canceled: [] as unknown[], saved: [] as unknown[], scanned: [] as unknown[], selections: [] as unknown[], unsubscribed: 0 };
  let emit: Emit = () => assert.fail('The stream has not been attached.');
  const chat = {
    host: {
      startTurn: async (input: unknown, options: unknown) => {
        calls.started.push({ input, options });
        return { runId: 'run-1' };
      },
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
    isAgentInstalled: ({ id }: { id: string }) => id !== 'opencode',
  };
  registerChatIpc({
    ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) } as never,
    ready: Promise.resolve(chat) as never,
    conversations: {
      create: () => ({ id: 'chat-1' }),
      loadMessages: () => past,
      saveMessage: ({ message }: { message: unknown }) => { calls.saved.push(message); },
    } as never,
    listAgents: async (input) => { calls.scanned.push(input); return []; },
    selection: {
      read: () => calls.selections.at(-1) ?? null,
      save: ({ selection }: { selection: unknown }) => { calls.selections.push(selection); },
    } as never,
    ownContents: () => sender as never,
    isTrustedFrame: ({ frameUrl }) => frameUrl === frame.url,
  });
  return { handlers, frame, sender, calls, pushed, emit: (event: RunProtocolEvent) => emit(event) };
}

function endEvent({ status = 'succeeded' }: { status?: 'succeeded' | 'canceled' | 'failed' }): RunProtocolEvent {
  return { kind: 'end', payload: { status, code: 0 } } as RunProtocolEvent;
}

const startInput = { requestId: 'turn-1', prompt: ' hello ', agentId: 'claude', model: 'opus', reasoning: 'high', attachmentPaths: ['/foreign'] };

describe('desktop chat IPC', () => {
  it('rejects missing frames, subframes, foreign pages and even trusted pages in other windows', async () => {
    const { handlers, frame, sender, calls } = setup();
    const detachedFrame = { ...frame, detached: true };
    const foreignFrame = { ...frame, url: 'https://foreign.example' };
    const invalid = [
      { sender, senderFrame: null },
      { sender, senderFrame: { ...frame, parent: {} } },
      { sender: { ...sender }, senderFrame: frame },
    ];
    const invocations = [CHAT_CHANNELS.start, CHAT_CHANNELS.stop, CHAT_CHANNELS.inventory,
      CHAT_CHANNELS.rescan, CHAT_CHANNELS.readSelection, CHAT_CHANNELS.saveSelection, CHAT_CHANNELS.listConversations,
      CHAT_CHANNELS.createConversation, CHAT_CHANNELS.loadConversation, CHAT_CHANNELS.renameConversation];
    for (const channel of invocations) {
      for (const event of invalid) await assert.rejects(handlers.get(channel)!(event, startInput), /untrusted frame/);
      for (const senderFrame of [detachedFrame, foreignFrame]) {
        sender.mainFrame = senderFrame;
        await assert.rejects(handlers.get(channel)!({ sender, senderFrame }, startInput), /untrusted frame/);
      }
      sender.mainFrame = frame;
    }
    assert.deepEqual(calls.started, []);
    assert.deepEqual(calls.scanned, []);
    assert.deepEqual(calls.selections, []);
  });

  it('lists, rescans and saves a valid picker selection from the trusted frame', async () => {
    const { handlers, frame, sender, calls } = setup();
    const event = { sender, senderFrame: frame };
    await handlers.get(CHAT_CHANNELS.inventory)!(event, { rescan: true });
    await handlers.get(CHAT_CHANNELS.rescan)!(event);
    assert.deepEqual(calls.scanned, [{ rescan: false }, { rescan: true }]);
    assert.equal(await handlers.get(CHAT_CHANNELS.readSelection)!(event), null);
    const selection = { agentId: 'claude', model: 'opus' };
    await handlers.get(CHAT_CHANNELS.saveSelection)!(event, { ...selection, executablePath: '/foreign' });
    assert.deepEqual(await handlers.get(CHAT_CHANNELS.readSelection)!(event), selection);
    await assert.rejects(handlers.get(CHAT_CHANNELS.saveSelection)!(event, { agentId: 'pi' }), /supported agent/);
  });

  it('rejects excluded agents, invalid model fields and uninstalled engines before starting a turn', async () => {
    const { handlers, frame, sender, calls } = setup();
    const start = handlers.get(CHAT_CHANNELS.start)!;
    const event = { sender, senderFrame: frame };
    await assert.rejects(start(event, { ...startInput, agentId: 'hermes' }), /supported agent/);
    await assert.rejects(start(event, { ...startInput, model: ['opus'] }), /supported agent/);
    await assert.rejects(start(event, { ...startInput, agentId: 'opencode' }), /no longer installed/);
    assert.deepEqual(calls.started, []);
    assert.deepEqual(calls.saved, []);
  });

  it('forwards parsed deltas once, persists the reply and discards raw output and late events', async () => {
    const { handlers, frame, sender, emit, pushed, calls } = setup();
    const event = { sender, senderFrame: frame };
    assert.deepEqual(await handlers.get(CHAT_CHANNELS.start)!(event, startInput), { runId: 'run-1' });
    assert.deepEqual(calls.started, [{
      input: { prompt: 'hello', agentId: 'claude' },
      options: { conversationId: 'chat-1', model: 'opus', reasoning: 'high' },
    }]);
    emit({ kind: 'stdout', payload: { chunk: 'hello from claude' } } as RunProtocolEvent);
    for (const delta of ['hello', ' from claude']) {
      emit({ kind: 'agent', payload: { type: 'text_delta', delta } } as RunProtocolEvent);
    }
    emit(endEvent({}));
    emit(endEvent({}));
    assert.deepEqual(pushed, [
      { channel: CHAT_CHANNELS.event, message: { requestId: 'turn-1', kind: 'text', text: 'hello' } },
      { channel: CHAT_CHANNELS.event, message: { requestId: 'turn-1', kind: 'text', text: ' from claude' } },
      { channel: CHAT_CHANNELS.event, message: { requestId: 'turn-1', kind: 'end', status: 'succeeded' } },
    ]);
    await Promise.resolve();
    assert.deepEqual(calls.saved[1], { id: 'run-1', role: 'assistant', content: 'hello from claude', runStatus: 'succeeded', agentId: 'claude' });
    assert.equal(calls.unsubscribed, 1);
  });

  it('reports Claude sign-in once, after the failed run releases the active turn', async () => {
    const { handlers, frame, sender, emit, pushed, calls } = setup();
    const start = handlers.get(CHAT_CHANNELS.start)!;
    const event = { sender, senderFrame: frame };
    await start(event, startInput);
    for (const delta of ['Not logged ', 'in · Please run /login']) {
      emit({ kind: 'agent', payload: { type: 'text_delta', delta } } as RunProtocolEvent);
    }
    emit({ kind: 'error', payload: { message: 'Not logged in · Please run /login' } } as RunProtocolEvent);
    assert.equal(pushed.length, 0);
    emit(endEvent({ status: 'failed' }));
    assert.deepEqual(pushed.map(({ message }) => message.kind), ['error', 'end']);
    const failure = pushed[0]?.message;
    assert.ok(failure?.kind === 'error');
    assert.match(failure.message, /Sign in to Claude Code.*\/login/);
    await Promise.resolve();
    assert.match(JSON.stringify(calls.saved[1]), /run_terminal/);
    await start(event, startInput);
  });

  it('allows Stop only for the current run and blocks a second active run', async () => {
    const { handlers, frame, sender, calls, emit } = setup();
    const event = { sender, senderFrame: frame };
    await handlers.get(CHAT_CHANNELS.start)!(event, startInput);
    await assert.rejects(handlers.get(CHAT_CHANNELS.start)!(event, startInput), /previous reply/);
    await handlers.get(CHAT_CHANNELS.stop)!(event, { runId: 'other' });
    assert.equal(calls.canceled.length, 0);
    const stopping = handlers.get(CHAT_CHANNELS.stop)!(event, { runId: 'run-1' });
    await Promise.resolve();
    assert.deepEqual(calls.canceled, [{ runId: 'run-1', reason: 'Stopped by the user.' }]);
    emit(endEvent({ status: 'canceled' }));
    await stopping;
    await handlers.get(CHAT_CHANNELS.start)!(event, startInput);
  });

  it('continues a stored conversation with prior context, preserving the user message ID', async () => {
    const { handlers, frame, sender, calls, emit } = setup({ past: [
      { id: 'previous', role: 'user', content: 'My favorite color is blue.' },
      { id: 'next', role: 'user', content: 'Old version' },
      { id: 'reply-next', role: 'assistant', content: 'Previous attempt' },
    ] });
    const event = { sender, senderFrame: frame };
    await handlers.get(CHAT_CHANNELS.start)!(event, { ...startInput, conversationId: 'existing-chat', messageId: 'next' });
    assert.deepEqual(calls.started, [{
      input: { prompt: 'Continue the conversation below. Respond to the latest user message.\n\n## user\nMy favorite color is blue.\n\n## Latest user message\nhello', agentId: 'claude' },
      options: { conversationId: 'existing-chat', model: 'opus', reasoning: 'high' },
    }]);
    emit(endEvent({}));
    await Promise.resolve();
    assert.deepEqual(calls.saved, [
      { id: 'next', role: 'user', content: 'hello' },
      { id: 'reply-next', role: 'assistant', content: '', runStatus: 'succeeded', agentId: 'claude' },
    ]);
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
