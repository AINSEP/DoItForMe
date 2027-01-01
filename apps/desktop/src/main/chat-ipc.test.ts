import { rememberSecret, forgetSecret } from '../contracts/redaction.ts';
import { EventType, type AGUIEvent, type RunAgentInput } from '@ag-ui/core';
import { setImmediate as tick } from 'node:timers/promises';
import type { ChatAgUiFrame } from '../contracts/chat-ag-ui.ts';
import { confirmationInterrupt } from '@jini-ai/chat/server/ag-ui/resume';
import { ChatAgUiTurn } from './chat-ag-ui-turn.ts';
import { createChatAgUiApprovals } from './composition/bridges/chat-adapters.ts';
import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { ChatMessage } from '@jini-ai/chat';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import { CHAT_CHANNELS } from '../contracts/bridge.ts';
import { approvalLifetimeMs } from '@difm/contracts';
import { CommandRefusal, CommandRegistry } from '@difm/commands';
import { randomUUID } from 'node:crypto';
import type { IpcMain, WebContents } from 'electron';
import { registerAgentPickerCommands, registerChatCommands, registerChatFileCommands } from '@difm/chat/tools';
import { supportsTaskRuns } from '@difm/tasks/tools';
import { ChatAgUi } from './chat-ipc.ts';
import { readAgentSelection } from './desktop-agent-selection.ts';
import type { CommandCaller } from './commands/service.ts';
import { mountChatCommands, mountChatStreams } from './composition/transport/chat.ts';
import { createCheckedIpc } from './composition/transport/handle-ipc.ts';
import { dispatchIpc } from './composition/transport/dispatch-ipc.ts';
import { RequestRefusal } from './composition/diagnostics/catalog.ts';
import { assertChatSender } from './composition/transport/sender.ts';

type Handler = (event: unknown, input?: unknown) => Promise<unknown>;
type Emit = (event: RunProtocolEvent) => void;

function completionSignal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function recordChatIO() {
  const eventOrder: string[] = [];
  const pushed: { channel: string; message: ChatAgUiFrame }[] = [];
  const saved: unknown[] = [];
  const terminalDelivered = completionSignal();
  return {
    eventOrder, pushed, saved, terminalDelivered: terminalDelivered.promise,
    send: (channel: string, message: ChatAgUiFrame) => {
      eventOrder.push(message.event.type);
      pushed.push({ channel, message });
      if (message.event.type === EventType.RUN_FINISHED || message.event.type === EventType.RUN_ERROR) terminalDelivered.resolve();
    },
    saveMessage: ({ message }: { message: ChatMessage }) => {
      eventOrder.push('persist:' + message.role);
      saved.push(message);
    },
  };
}

function setup({ startError, refuseStream = false, replayEnd = false, past = [] }: {
  startError?: Error; refuseStream?: boolean; replayEnd?: boolean; past?: ChatMessage[];
} = {}) {
  const handlers = new Map<string, Handler>();
  const frame = { url: 'file:///ok', parent: null, detached: false };
  const { eventOrder, pushed, saved, send, saveMessage, terminalDelivered } = recordChatIO();
  const sender = { mainFrame: frame, isDestroyed: () => false, once: () => {}, removeListener: () => {}, send };
  const calls = { started: [] as unknown[], canceled: [] as unknown[], saved, scanned: [] as unknown[], typed: [] as string[], selections: [] as unknown[], unsubscribed: 0 };
  let emit: Emit = () => assert.fail('The stream has not been attached.');
  const subscriptionClosed = completionSignal();
  const chat = {
    host: {
      startTurn: async (input: unknown, options: unknown) => {
        calls.started.push({ input, options });
        if (startError) throw startError;
        return { runId: 'run-1' };
      },
      lifecycle: {
        cancel: async (input: unknown) => { calls.canceled.push(input); },
        stream: async ({ onEvent }: { onEvent: Emit }) => {
          emit = onEvent;
          if (refuseStream) return { kind: 'unknown-run' };
          if (replayEnd) emit(endEvent({}));
          return { kind: 'ok', unsubscribe: () => { calls.unsubscribed++; subscriptionClosed.resolve(); } };
        },
      },
    },
    measureStartup: <T>(_agentId: string, start: () => T) => start(),
    bufferedText: () => '',
    finishRun: async () => {},
    isAgentInstalled: ({ id }: { id: string }) => id !== 'antigravity',
  };
  const ports: ConstructorParameters<typeof ChatAgUi>[0]['ports'] = {
    ready: Promise.resolve(chat) as never,
    conversations: {
      create: () => ({ id: 'chat-1' }),
      loadMessages: () => past,
      saveMessage,
    } as never,
    typed: (messageId: string) => { calls.typed.push(messageId); },
    selection: {
      read: () => calls.selections.at(-1) ?? null,
      save: ({ selection }: { selection: unknown }) => { calls.selections.push(selection); },
    } as never,
  };
  const agUi = new ChatAgUi({ ports, approvals: createChatAgUiApprovals() });
  mountFixture({ ports, agUi, handlers, sender: sender as unknown as WebContents, url: frame.url,
    listAgents: async (input) => { calls.scanned.push(input); return []; } });
  return { handlers, frame, sender, calls, pushed, eventOrder, terminalDelivered, subscriptionClosed: subscriptionClosed.promise, emit: (event: RunProtocolEvent) => emit(event) };
}

function mountFixture({ ports, agUi, handlers, sender, url, listAgents }: {
  ports: ConstructorParameters<typeof ChatAgUi>[0]['ports']; agUi: ChatAgUi;
  handlers: Map<string, Handler>; sender: WebContents; url: string;
  listAgents: Parameters<typeof registerAgentPickerCommands>[0]['listAgents'];
}) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  registerChatCommands({ ...ports, registry, chat: agUi, trashChat: () => {} });
  registerChatFileCommands(registry, { upload: async () => [], resolve: async () => [], references: () => [], openPublicLink: async () => {} });
  registry.register({ info: { id: 'chat.saveReferences', description: 'fixture', risk: 'local-reversible', inputSchema: {}, outputSchema: {}, undoable: false },
    prepare: () => ({ risk: 'local-reversible', apply: async () => ({ output: [] }) }) });
  registerAgentPickerCommands({ registry, supportsTaskRuns, ...ports.selection, listAgents, validate: (input) => readAgentSelection({ input }),
    fastModelAvailable: () => false, changed: () => {} });
  const ipcMain = dispatchIpc({ ipcMain: { handle: (channel, handler) => { handlers.set(channel, handler as unknown as Handler); } } satisfies Pick<IpcMain, 'handle'>,
    dispatch: async (_operation, work) => work() });
  const ipc = createCheckedIpc({ ipcMain,
    assertSender: ({ event }) => assertChatSender({ event, ports: { ownContents: () => sender, isTrustedFrame: ({ frameUrl }) => frameUrl === url } }) });
  mountChatCommands(ipc, registry);
  mountChatStreams(ipc, agUi);
}

function endEvent({ status = 'succeeded' }: { status?: 'succeeded' | 'canceled' | 'failed' }): RunProtocolEvent {
  return { kind: 'end', payload: { status, code: 0 } } as RunProtocolEvent;
}

const runInput: RunAgentInput = {
  threadId: 'chat-1', runId: 'turn-1', state: null, tools: [], context: [],
  messages: [{ id: 'next', role: 'user', content: ' hello ' }],
  forwardedProps: { agentId: 'claude', model: 'opus', reasoning: 'high' },
};
const startInput = { deliveryId: 'reader-1', input: runInput };
const request = (input: Partial<RunAgentInput>) => ({ ...startInput, input: { ...runInput, ...input } });

it('Desktop chat IPC rejects missing frames, subframes, foreign pages and even trusted pages in other windows', async () => {
  const { handlers, frame, sender, calls } = setup();
  const detachedFrame = { ...frame, detached: true };
  const foreignFrame = { ...frame, url: 'https://foreign.example' };
  const invalid = [
    { sender, senderFrame: null },
    { sender, senderFrame: { ...frame, parent: {} } },
    { sender: { ...sender }, senderFrame: frame },
  ];
  const invocations = [CHAT_CHANNELS.start, CHAT_CHANNELS.stop, CHAT_CHANNELS.detach, CHAT_CHANNELS.inventory,
    CHAT_CHANNELS.rescan, CHAT_CHANNELS.readSelection, CHAT_CHANNELS.saveSelection, CHAT_CHANNELS.listConversations,
    CHAT_CHANNELS.createConversation, CHAT_CHANNELS.loadConversation, CHAT_CHANNELS.renameConversation];
  for (const channel of invocations) {
    for (const event of invalid) await assert.rejects(handlers.get(channel)!(event, startInput), RequestRefusal);
    for (const senderFrame of [detachedFrame, foreignFrame]) {
      sender.mainFrame = senderFrame;
      await assert.rejects(handlers.get(channel)!({ sender, senderFrame }, startInput), RequestRefusal);
    }
    sender.mainFrame = frame;
  }
  assert.deepEqual(calls.started, []);
  assert.deepEqual(calls.scanned, []);
  assert.deepEqual(calls.selections, []);
});

it('Desktop chat IPC lists, rescans and saves a valid picker selection from the trusted frame', async () => {
  const { handlers, frame, sender, calls } = setup();
  const event = { sender, senderFrame: frame };
  await handlers.get(CHAT_CHANNELS.inventory)!(event, { rescan: true });
  await handlers.get(CHAT_CHANNELS.rescan)!(event);
  assert.deepEqual(calls.scanned, [{ rescan: false }, { rescan: true }]);
  assert.equal(await handlers.get(CHAT_CHANNELS.readSelection)!(event), null);
  const selection = { agentId: 'claude', model: 'opus' };
  await assert.rejects(handlers.get(CHAT_CHANNELS.saveSelection)!(event, { ...selection, executablePath: '/foreign' }), (error) => error instanceof CommandRefusal && error.code === 'INPUT');
  await handlers.get(CHAT_CHANNELS.saveSelection)!(event, selection);
  assert.deepEqual(await handlers.get(CHAT_CHANNELS.readSelection)!(event), selection);
  await assert.rejects(handlers.get(CHAT_CHANNELS.saveSelection)!(event, { agentId: 'pi' }), /supported agent/);
});

it('Desktop chat IPC rejects excluded agents, invalid model fields and uninstalled engines before starting a turn', async () => {
  const { handlers, frame, sender, calls } = setup();
  const start = handlers.get(CHAT_CHANNELS.start)!;
  const event = { sender, senderFrame: frame };
  await assert.rejects(start(event, request({ forwardedProps: { agentId: 'hermes' } })), /supported agent/);
  await assert.rejects(start(event, request({ forwardedProps: { agentId: 'claude', model: ['opus'] } })), /supported agent/);
  await start(event, request({ forwardedProps: { agentId: 'antigravity' } }));
  await tick();
  assert.deepEqual(calls.started, []);
  assert.deepEqual(calls.saved, []);
});

for (const [name, mark, expected] of [['a request without the typed mark', {}, []], ['the composer mark', { typed: true }, ['next']]] as const) {
  it(`Desktop chat IPC records a typed message only from ${name}`, async () => {
    const { handlers, frame, sender, calls } = setup();
    await handlers.get(CHAT_CHANNELS.start)!({ sender, senderFrame: frame }, request({ forwardedProps: { ...runInput.forwardedProps, ...mark } }));
    await tick();
    assert.deepEqual(calls.typed, expected);
    // Full CLI access reads this mark, so only the composer's message carries it.
    assert.equal((calls.started[0] as { options: { scope: { typedByPerson?: boolean } } }).options.scope.typedByPerson, expected.length > 0);
  });
}

it('saves the folders added to a message with it, so they still show on the sent message', async () => {
  const { handlers, frame, sender, calls } = setup();
  await handlers.get(CHAT_CHANNELS.start)!({ sender, senderFrame: frame },
    request({ forwardedProps: { ...runInput.forwardedProps, folders: ['Harbor festival/Maps'] } }));
  await tick();
  assert.deepEqual((calls.saved[0] as ChatMessage).folders, ['Harbor festival/Maps']);
});

it('Desktop chat IPC forwards AG-UI text once and persists the reply', async () => {
  const { handlers, frame, sender, emit, calls, eventOrder, subscriptionClosed, terminalDelivered } = setup();
  await handlers.get(CHAT_CHANNELS.start)!({ sender, senderFrame: frame }, startInput);
  await tick();
  emit({ kind: 'stdout', payload: { chunk: 'ignored raw output' } } as RunProtocolEvent);
  for (const delta of ['hello', ' from claude']) {
    emit({ kind: 'agent', payload: { type: 'text_delta', delta } } as RunProtocolEvent);
  }
  emit(endEvent({}));
  emit(endEvent({}));
  // The event pump can yield between chunks, including before the terminal event.
  await Promise.all([subscriptionClosed, terminalDelivered]);
  assert.deepEqual(eventOrder, [
    EventType.RUN_STARTED, EventType.STATE_SNAPSHOT, EventType.STEP_STARTED, 'persist:user', EventType.STEP_FINISHED, EventType.TEXT_MESSAGE_START,
    EventType.TEXT_MESSAGE_CONTENT, EventType.TEXT_MESSAGE_CONTENT, 'persist:assistant', EventType.TEXT_MESSAGE_END,
    EventType.STATE_DELTA, EventType.RUN_FINISHED,
  ]);
  assert.deepEqual(calls.saved[1], { id: 'reply-next', role: 'assistant', content: 'hello from claude',
    runStatus: 'succeeded', agentId: 'claude' });
  assert.equal(calls.unsubscribed, 1);
});

it('Desktop chat IPC reports Claude sign-in once and releases the run', async () => {
  const { handlers, frame, sender, emit, pushed, calls, terminalDelivered, subscriptionClosed } = setup();
  const start = handlers.get(CHAT_CHANNELS.start)!;
  const event = { sender, senderFrame: frame };
  await start(event, startInput);
  await tick();
  for (const delta of ['Not logged ', 'in · Please run /login']) {
    emit({ kind: 'agent', payload: { type: 'text_delta', delta } } as RunProtocolEvent);
  }
  emit({ kind: 'error', payload: { message: 'Not logged in · Please run /login' } } as RunProtocolEvent);
  emit(endEvent({ status: 'failed' }));
  await Promise.all([subscriptionClosed, terminalDelivered]);
  const failure = pushed.at(-1)?.message.event;
  assert.ok(failure?.type === EventType.RUN_ERROR);
  assert.match(failure.message, /Sign in to Claude Code.*\/login/);
  assert.match(JSON.stringify(calls.saved[1]), /run_terminal/);
  await start(event, request({ runId: 'next-run' }));
});

it('Desktop chat IPC allows Stop for the logical run ID and blocks a second active run', async () => {
  const { handlers, frame, sender, calls, emit } = setup();
  const event = { sender, senderFrame: frame };
  await handlers.get(CHAT_CHANNELS.start)!(event, startInput);
  await tick();
  await assert.rejects(handlers.get(CHAT_CHANNELS.start)!(event, request({ runId: 'second' })), /already exists|previous reply/);
  await handlers.get(CHAT_CHANNELS.stop)!(event, { runId: 'other' });
  assert.equal(calls.canceled.length, 0);
  const stopping = handlers.get(CHAT_CHANNELS.stop)!(event, { runId: 'turn-1' });
  assert.deepEqual(calls.canceled, [{ runId: 'run-1', reason: 'Stopped by the user.' }]);
  emit(endEvent({ status: 'canceled' }));
  await stopping;
});

it('Desktop chat IPC continues from persisted context and preserves the user message ID', async () => {
  const { handlers, frame, sender, calls, emit } = setup({ past: [
    { id: 'previous', role: 'user', content: 'My favorite color is blue.' },
    { id: 'next', role: 'user', content: 'Old version' },
    { id: 'reply-next', role: 'assistant', content: 'Previous attempt' },
  ] });
  await handlers.get(CHAT_CHANNELS.start)!({ sender, senderFrame: frame }, request({ threadId: 'existing-chat' }));
  await tick();
  assert.match(JSON.stringify(calls.started[0]), /My favorite color is blue/);
  assert.doesNotMatch(JSON.stringify(calls.started[0]), /Old version|Previous attempt/);
  emit(endEvent({}));
  await tick();
  assert.deepEqual(calls.saved[0], { id: 'next', role: 'user', content: 'hello', attachments: undefined, secretRedaction: undefined });
});

it('Desktop chat IPC cancels on stream failure and releases a replayed subscription', async () => {
  const refused = setup({ refuseStream: true });
  const replayed = setup({ replayEnd: true });
  await refused.handlers.get(CHAT_CHANNELS.start)!({ sender: refused.sender, senderFrame: refused.frame }, startInput);
  await replayed.handlers.get(CHAT_CHANNELS.start)!({ sender: replayed.sender, senderFrame: replayed.frame }, startInput);
  await Promise.all([refused.terminalDelivered, replayed.subscriptionClosed]);
  assert.equal(refused.pushed.at(-1)?.message.event.type, EventType.RUN_ERROR);
  assert.equal(refused.calls.canceled.length, 1);
  assert.equal(replayed.calls.unsubscribed, 1);
});

it('keeps events arriving during approval in the continuation segment', () => {
  const turn = new ChatAgUiTurn({ runId: 'turn-1', threadId: 'chat-1', owner: 'app' });
  turn.emit(confirmationInterrupt({ threadId: 'chat-1', runId: 'turn-1',
    interrupt: { id: 'confirm-1', reason: 'confirmation' } }));
  turn.project({ kind: 'text', text: 'waiting event' });

  const paused: AGUIEvent[] = [];
  turn.follow({ replay: true, sink: (event) => paused.push(event) });
  assert.deepEqual(paused.map(({ type }) => type), [EventType.RUN_STARTED, EventType.STATE_SNAPSHOT, EventType.STEP_STARTED, EventType.RUN_FINISHED]);

  const resumed: AGUIEvent[] = [];
  turn.beginSegment({ runId: 'turn-2' });
  turn.follow({ replay: false, sink: (event) => resumed.push(event) });
  assert.deepEqual(resumed.map(({ type }) => type), [
    EventType.RUN_STARTED, EventType.STATE_SNAPSHOT, EventType.STEP_FINISHED, EventType.TEXT_MESSAGE_START, EventType.TEXT_MESSAGE_CONTENT,
  ]);
  assert.equal(resumed[2]?.type === EventType.STEP_FINISHED && resumed[2].stepName, 'prepare');
  assert.equal(resumed[4]?.type === EventType.TEXT_MESSAGE_CONTENT && resumed[4].delta, 'waiting event');
  assert.equal(paused.length, 4);
});

it('yields to the main loop during a 2,000-event chat burst without losing or reordering text', async () => {
  const { handlers, frame, sender, emit, pushed, calls } = setup();
  await handlers.get(CHAT_CHANNELS.start)!({ sender, senderFrame: frame }, startInput);
  await tick();
  const deltas = Array.from({ length: 2_000 }, (_, i) => ` #${i}`);
  const delivered = () => pushed.flatMap(({ message: { event } }) =>
    event.type === EventType.TEXT_MESSAGE_CONTENT ? [event.delta] : []);
  const duringBurst = tick().then(() => delivered().length);
  for (const delta of deltas) emit({ kind: 'agent', payload: { type: 'text_delta', delta } } as RunProtocolEvent);
  emit(endEvent({}));
  const early = await duringBurst;
  assert(early > 0 && early < deltas.length, `main loop ran after ${early} of ${deltas.length} events`);
  for (let i = 0; i < 100 && pushed.at(-1)?.message.event.type !== EventType.RUN_FINISHED; i++) await tick();
  assert.equal(pushed.at(-1)?.message.event.type, EventType.RUN_FINISHED);
  assert.deepEqual(delivered(), deltas);
  assert.equal((calls.saved[1] as ChatMessage).content, deltas.join(''));
});

async function rejectedStart(startError: Error) {
  const { handlers, sender, frame, calls, pushed } = setup({ startError });
  const start = handlers.get(CHAT_CHANNELS.start);
  assert.ok(start);
  await start({ sender, senderFrame: frame }, startInput);
  await tick();
  assert.equal(calls.saved.length, 2);
  const errors = pushed.map(({ message }) => message.event).filter((event) => event.type === EventType.RUN_ERROR);
  assert.equal(errors.length, 1);
  return { saved: calls.saved[1], error: errors[0] };
}

it('a failed launch at the usage limit persists the same safe reason as the single terminal error', async (t) => {
  rememberSecret('test-key-9234', 'launch');
  t.after(() => forgetSecret('launch'));
  const { saved, error } = await rejectedStart(new Error('Quota exhausted for test-key-9234'));
  assert.equal(error?.message, 'The selected agent reached its usage limit.');
  assert.doesNotMatch(error?.message ?? '', /test-key-9234/u);
  assert.deepEqual(saved, { id: 'reply-next', role: 'assistant', content: '', runStatus: 'failed', agentId: 'claude',
    events: [{ kind: 'status', code: 'run_terminal', label: error?.message }] });
});

it('an approval-required launch uses built-in tool names from the structured refusal', async () => {
  const refusal = Object.assign(new Error('Private provider response'), {
    code: 'NATIVE_TOOL_APPROVAL_REQUIRED',
    details: { keys: ['web_search', 'shell', 'invalid tool text'] },
  });
  const { saved, error } = await rejectedStart(refusal);
  const message = 'The selected agent needs your approval to use these built-in tools (web search, shell).';
  assert.equal(error?.message, message);
  assert.deepEqual((saved as ChatMessage).events, [{ kind: 'status', code: 'run_terminal', label: message }]);
});

it('an AbortError during launch saves a cancellation and sends only the abort terminal', async () => {
  const { saved, error } = await rejectedStart(new DOMException('interrupted', 'AbortError'));
  assert.deepEqual(saved, { id: 'reply-next', role: 'assistant', content: '', runStatus: 'canceled', agentId: 'claude' });
  assert.equal(error?.code, 'abort');
});

it('an expired AG-UI interrupt can only request another confirmation for its original owner', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const approvals = createChatAgUiApprovals();
  const turn = new ChatAgUiTurn({ owner: 'relay', threadId: runInput.threadId, runId: runInput.runId });
  const result = approvals.request({ turn, signal: turn.lifetime, title: 'Review', message: 'Continue?', detail: 'Exact action' });
  const card = () => {
    const events: AGUIEvent[] = [];
    turn.follow({ sink: (event) => events.push(event), replay: false });
    const event = events.find((item) => item.type === EventType.CUSTOM);
    assert.ok(event?.type === EventType.CUSTOM);
    return event.value as { exchangeId: string; retryId: string; detail: string; expiresAtMs: number };
  };
  const resume = (interruptId: string, owner = 'relay') => approvals.resume({ owner, input: {
    ...runInput, messages: [], runId: randomUUID(), parentRunId: turn.segmentId, resume: [{ interruptId, status: 'resolved', payload: 'allow' }],
  } });
  const first = card();
  assert.equal(first.expiresAtMs, Date.now() + approvalLifetimeMs, 'the card expires when the command queue does');
  t.mock.timers.tick(approvalLifetimeMs + 1);
  assert.throws(() => resume(first.exchangeId));
  assert.throws(() => resume(first.retryId, 'other'));
  resume(first.retryId);
  const fresh = card();
  assert.equal(fresh.detail, first.detail);
  assert.notEqual(fresh.exchangeId, first.exchangeId);
  resume(fresh.exchangeId);
  assert.equal(await result, true);
});

it('an AG-UI approval reports an explicit deny and an unanswered retry window separately', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const approvals = createChatAgUiApprovals();
  const reasons: string[] = [];
  const review = () => {
    const turn = new ChatAgUiTurn({ owner: 'relay', threadId: runInput.threadId, runId: runInput.runId });
    const result = approvals.request({ turn, signal: turn.lifetime, title: 'Review', message: 'Continue?', detail: 'Exact action',
      refused: (reason) => reasons.push(reason) });
    const events: AGUIEvent[] = [];
    turn.follow({ sink: (event) => events.push(event), replay: false });
    const event = events.find((item) => item.type === EventType.CUSTOM);
    assert.ok(event?.type === EventType.CUSTOM);
    return { result, turn, card: event.value as { exchangeId: string } };
  };
  const denied = review();
  approvals.resume({ owner: 'relay', input: { ...runInput, messages: [], runId: randomUUID(), parentRunId: denied.turn.segmentId,
    resume: [{ interruptId: denied.card.exchangeId, status: 'resolved', payload: 'deny' }] } });
  assert.equal(await denied.result, false);
  assert.deepEqual(reasons.splice(0), ['declined']);

  const unanswered = review();
  t.mock.timers.tick(approvalLifetimeMs + 1);
  t.mock.timers.tick(300_000);
  assert.equal(await unanswered.result, false);
  assert.deepEqual(reasons, ['expired']);
});

it('streams the command once and omits the internal dispatch receipt', async () => {
  const { handlers, frame, sender, emit, pushed, calls, terminalDelivered } = setup();
  await handlers.get(CHAT_CHANNELS.start)!({ sender, senderFrame: frame }, startInput);
  await tick();
  emit({ kind: 'agent', payload: { type: 'tool_use', id: 'visible', name: 'task.list', input: {} } } as RunProtocolEvent);
  emit({ kind: 'agent', payload: { type: 'tool_use', id: 'internal', name: 'difm_command_dispatch',
    input: { token: '[masked]', toolId: 'task.list' }, toolOrigin: 'bridge' } } as RunProtocolEvent);
  emit({ kind: 'agent', payload: { type: 'tool_result', toolUseId: 'internal', content: 'Internal failure', isError: true } } as RunProtocolEvent);
  emit({ kind: 'agent', payload: { type: 'tool_result', toolUseId: 'visible', content: 'Unavailable', isError: true } } as RunProtocolEvent);
  emit(endEvent({}));
  await terminalDelivered;

  const stored = (calls.saved[1] as ChatMessage).events ?? [];
  assert.deepEqual(stored.flatMap(event => event.kind === 'tool_use' ? [event.name] : []), ['task.list']);
  assert.deepEqual(stored.flatMap(event => event.kind === 'tool_result' ? [event.content] : []), ['Unavailable']);
  assert.doesNotMatch(JSON.stringify(stored), /difm_command_dispatch|Internal failure/u);
  const events = pushed.map(({ message }) => message.event);
  assert.deepEqual(events.flatMap((event) => event.type === EventType.TOOL_CALL_START ? [event.toolCallName] : []), ['task.list']);
  assert.deepEqual(events.flatMap((event) => event.type === EventType.TOOL_CALL_RESULT
    ? [{ id: event.toolCallId, isError: 'isError' in event && event.isError }] : []), [{ id: 'visible', isError: true }]);
  assert.doesNotMatch(JSON.stringify(events), /difm_command_dispatch|\[masked\]|Internal failure/);
});
