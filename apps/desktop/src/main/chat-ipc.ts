import { randomUUID } from 'node:crypto';
import { buildTranscript, MAX_CONVERSATION_TITLE_LENGTH } from '@jini-ai/chat';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { CHAT_CHANNELS, MAX_CHAT_PROMPT_LENGTH, type ChatEvent, type ChatStart } from '../contracts/bridge.ts';
import { documentReferences } from '../contracts/notes.ts';
import { pdfIdsInMessage } from '../contracts/pdf.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import { sessionFromEvent, type ChatRunStore } from './chat-runs.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import { desktopToolProfile } from './desktop-agent-turn-policy.ts';
import { readAgentSelection, type createAgentSelectionStore } from './desktop-agent-selection.ts';
import type { startDesktopInventory } from './desktop-inventory-cache.ts';
import { streamChatRun } from './chat-run-stream.ts';

interface ChatIpcPorts {
  ipcMain: Pick<IpcMain, 'handle'>;
  ready: Promise<DesktopChat>;
  conversations: ChatDatabasePorts['conversations'];
  runs?: ChatRunStore;
  historyReady?: Promise<unknown>;
  selection: ReturnType<typeof createAgentSelectionStore>;
  listAgents: ReturnType<typeof startDesktopInventory>['listAgents'];
  ownContents: () => WebContents | undefined;
  isTrustedFrame: (input: { frameUrl: string }) => boolean;
}

interface ActiveTurn {
  sender: WebContents;
  runId?: string;
  settled: Promise<void>;
}

export function assertChatSender({ event, ports }: { event: IpcMainInvokeEvent; ports: Pick<ChatIpcPorts, 'ownContents' | 'isTrustedFrame'> }): void {
  const frame = event.senderFrame;
  if (event.sender !== ports.ownContents() || !frame || frame !== event.sender.mainFrame || frame.detached || frame.parent !== null || !ports.isTrustedFrame({ frameUrl: frame.url })) {
    throw new Error('Rejected chat request from an untrusted frame.');
  }
}

function readId({ value }: { value: unknown }): string {
  if (typeof value !== 'string' || !/^[\w-]{1,80}$/u.test(value)) throw new Error('Invalid chat or message ID.');
  return value;
}

function readPrompt({ value }: { value: unknown }): string {
  const prompt = typeof value === 'string' ? value.trim() : '';
  if (!prompt || prompt.length > MAX_CHAT_PROMPT_LENGTH) throw new Error('A chat message must contain 1 to 32,000 characters.');
  return prompt;
}

function readStart({ input }: { input: Partial<ChatStart> | null }): ChatStart {
  const requestId = readId({ value: input?.requestId });
  const prompt = readPrompt({ value: input?.prompt });
  const selection = readAgentSelection({ input });
  if (!selection) throw new Error('Choose a supported agent and model.');
  return {
    requestId, prompt, ...selection,
    ...(input?.conversationId === undefined ? {} : { conversationId: readId({ value: input.conversationId }) }),
    ...(input?.messageId === undefined ? {} : { messageId: readId({ value: input.messageId }) }),
  };
}

function promptWithHistory({ prompt, history }: { prompt: string; history: Awaited<ReturnType<ChatIpcPorts['conversations']['loadMessages']>> }) {
  const intro = 'Continue the conversation below. Respond to the latest user message.\n\n';
  const heading = '\n\n## Latest user message\n';
  const budget = MAX_CHAT_PROMPT_LENGTH - prompt.length - intro.length - heading.length;
  if (budget <= 0 || !history.length) return prompt;
  const transcript = buildTranscript({ history: history.slice(-12) }, { maxMessageChars: 2000 });
  return `${intro}${transcript.slice(-budget)}${heading}${prompt}`;
}

async function prepareConversationTurn({ input, conversations, runs }: { input: ChatStart; conversations: ChatIpcPorts['conversations']; runs?: ChatRunStore }) {
  const conversationId = input.conversationId ?? (await conversations.create({})).id;
  runs?.protect?.({ requestId: input.requestId, id: conversationId });
  const messageId = input.messageId ?? randomUUID();
  const messages = await conversations.loadMessages({ conversationId });
  const retryIndex = messages.findIndex(({ id }) => id === messageId);
  const history = retryIndex === -1 ? messages : messages.slice(0, retryIndex);
  const prompt = promptWithHistory({ prompt: input.prompt, history });
  await conversations.saveMessage({ conversationId, message: { id: messageId, role: 'user', content: input.prompt } });
  return { conversationId, prompt };
}

function chatTurnOptions({ input, conversationId }: { input: ChatStart; conversationId: string }) {
  const { model, reasoning } = input;
  const pdfFileIds = pdfIdsInMessage({ prompt: input.prompt });
  return { conversationId, ...(model === undefined ? {} : { model }), ...(reasoning === undefined ? {} : { reasoning }),
    scope: { externalWritesAllowed: false, libraryChatId: conversationId, pdfFileIds, documentRefs: documentReferences({ prompt: input.prompt }), memoryQuery: input.prompt, toolProfile: desktopToolProfile({ id: input.agentId }) } };
}

async function startChat({ chat, conversations, runs, event, input, turn, clear, push }: {
  chat: DesktopChat; conversations: ChatIpcPorts['conversations']; runs?: ChatRunStore; event: IpcMainInvokeEvent; input: ChatStart; turn: ActiveTurn;
  clear: () => void; push: (message: ChatEvent) => void;
}): Promise<{ runId: string }> {
  const { host } = chat;
  const { sender } = event;
  const { agentId } = input;
  if (!chat.isAgentInstalled({ id: agentId })) throw new Error('The selected agent is no longer installed. Rescan PATH.');
  if (sender.isDestroyed()) throw new Error('The assistant window closed.');
  const { conversationId, prompt } = await prepareConversationTurn({ input, conversations, runs });
  const { runId } = await host.startTurn({ prompt, agentId }, chatTurnOptions({ input, conversationId }));
  turn.runId = runId;
  const cancel = () => host.lifecycle.cancel({ runId, reason: 'The assistant window closed.' });
  const destroyed = () => { void cancel().catch((error: unknown) => console.error('[difm] Could not stop the agent', error)); };
  if (sender.isDestroyed()) destroyed();
  else sender.once('destroyed', destroyed);
  const release = () => { sender.removeListener('destroyed', destroyed); clear(); };
  try {
    const id = input.messageId ? `reply-${input.messageId}` : runId;
    const link = { runId, conversationId, messageId: id, agentId };
    runs?.start(link);
    await streamChatRun({
      lifecycle: host.lifecycle, runId, requestId: input.requestId, agentId, push,
      ...(runs ? { observe: (event) => {
        const sessionId = sessionFromEvent({ event });
        if (sessionId) void runs.reportSession({ conversationId, agentId, sessionId }).catch(logChatWriteError);
      } } : {}),
      finish: ({ content, events, status }) => {
        release();
        const message = { id, role: 'assistant', content, runStatus: status, agentId, ...(events.length ? { events } : {}) } as const;
        const write = runs ? runs.finish({ link, reply: { content, events, status } })
          : Promise.resolve().then(() => conversations.saveMessage({ conversationId, message }));
        void write.catch(logChatWriteError);
      },
    });
  } catch (error) {
    release();
    await cancel();
    throw error;
  }
  return { runId };
}

function logChatWriteError(error: unknown) {
  console.error('[difm] Could not save the assistant reply', error);
}

function pushToFrame({ event, ports, message }: { event: IpcMainInvokeEvent; ports: ChatIpcPorts; message: ChatEvent }): void {
  const { sender, senderFrame } = event;
  if (sender.isDestroyed() || !senderFrame || senderFrame.detached || senderFrame !== sender.mainFrame) return;
  if (ports.isTrustedFrame({ frameUrl: senderFrame.url })) sender.send(CHAT_CHANNELS.event, message);
}

export function registerChatIpc(ports: ChatIpcPorts): void {
  let active: ActiveTurn | undefined;
  ports.ipcMain.handle(CHAT_CHANNELS.start, async (event, raw: Partial<ChatStart> | null) => {
    assertChatSender({ event, ports });
    const input = readStart({ input: raw });
    if (active) throw new Error('The assistant is still finishing the previous reply.');
    let settle!: () => void;
    const settled = new Promise<void>((resolve) => { settle = resolve; });
    const turn = { sender: event.sender, settled };
    active = turn;
    ports.runs?.protect?.({ requestId: input.requestId, id: input.conversationId });
    const clear = () => {
      if (active === turn) active = undefined;
      settle();
    };
    try {
      const chat = await ports.ready;
      return await startChat({ chat, conversations: ports.conversations, event, input, turn, clear,
        ...(ports.runs ? { runs: ports.runs } : {}), push: (message) => pushToFrame({ event, ports, message }) });
    } catch (error) {
      clear();
      throw error;
    } finally {
      ports.runs?.unprotect?.({ requestId: input.requestId });
    }
  });
  ports.ipcMain.handle(CHAT_CHANNELS.stop, async (event, input: { runId?: unknown } | null) => {
    assertChatSender({ event, ports });
    const turn = active;
    if (!turn?.runId || turn.sender !== event.sender || turn.runId !== input?.runId) return;
    await (await ports.ready).host.lifecycle.cancel({ runId: turn.runId, reason: 'Stopped by the user.' });
    await turn.settled;
  });
  registerAgentPickerIpc(ports);
  registerConversationIpc(ports);
}

function registerConversationIpc(ports: ChatIpcPorts): void {
  const { ipcMain, conversations } = ports;
  ipcMain.handle(CHAT_CHANNELS.listConversations, async (event) => {
    assertChatSender({ event, ports });
    await ports.historyReady;
    return conversations.list({});
  });
  ipcMain.handle(CHAT_CHANNELS.createConversation, async (event) => {
    assertChatSender({ event, ports });
    await ports.historyReady;
    return conversations.create({});
  });
  ipcMain.handle(CHAT_CHANNELS.loadConversation, async (event, input: { conversationId?: unknown } | null) => {
    assertChatSender({ event, ports });
    await ports.historyReady;
    return conversations.loadMessages({ conversationId: readId({ value: input?.conversationId }) });
  });
  ipcMain.handle(CHAT_CHANNELS.renameConversation, async (event, input: { id?: unknown; title?: unknown } | null) => {
    assertChatSender({ event, ports });
    const id = readId({ value: input?.id });
    const title = typeof input?.title === 'string' ? input.title.trim() : '';
    if (!title || title.length > MAX_CONVERSATION_TITLE_LENGTH) throw new Error('Invalid conversation title.');
    await ports.historyReady;
    return conversations.rename({ id, title });
  });
}

function registerAgentPickerIpc(ports: ChatIpcPorts): void {
  const list = ({ rescan }: { rescan: boolean }) => async (event: IpcMainInvokeEvent) => {
    assertChatSender({ event, ports });
    return ports.listAgents({ rescan });
  };
  ports.ipcMain.handle(CHAT_CHANNELS.inventory, list({ rescan: false }));
  ports.ipcMain.handle(CHAT_CHANNELS.rescan, list({ rescan: true }));
  ports.ipcMain.handle(CHAT_CHANNELS.readSelection, async (event) => {
    assertChatSender({ event, ports });
    return ports.selection.read();
  });
  ports.ipcMain.handle(CHAT_CHANNELS.saveSelection, async (event, input: unknown) => {
    assertChatSender({ event, ports });
    const selection = readAgentSelection({ input });
    if (!selection) throw new Error('Choose a supported agent and model.');
    ports.selection.save({ selection });
  });
}
