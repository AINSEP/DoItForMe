import { z } from 'zod';
import { emptyInput, registerAction } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import { randomUUID } from 'node:crypto';
import { buildTranscript, MAX_CONVERSATION_TITLE_LENGTH } from '@jini-ai/chat';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { CHAT_CHANNELS, MAX_CHAT_PROMPT_LENGTH, type ChatEvent, type ChatStart } from '../contracts/bridge.ts';
import { documentReferences } from '../contracts/notes.ts';
import { chatFileReference, maxChatFiles } from '../contracts/chat-files.ts';
import type { ChatFiles } from './chat-files.ts';
import { surfaceSnapshots } from '../contracts/chat-ui-events.ts';
import { pdfIdsInMessage } from '../contracts/pdf.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import { sessionFromEvent, type ChatRunStore } from './chat-runs.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import { desktopToolProfile } from './desktop-agent-turn-policy.ts';
import { readAgentSelection, type createAgentSelectionStore } from './desktop-agent-selection.ts';
import type { startDesktopInventory } from './desktop-inventory-cache.ts';
import { streamChatRun } from './chat-run-stream.ts';
import { workspaceContext } from '../contracts/workspace-context.ts';

interface ChatIpcPorts {
  ipcMain: Pick<IpcMain, 'handle'>;
  registry?: DesktopRegistry;
  ready: Promise<DesktopChat>;
  files?: ChatFiles;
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

function validatedAttachmentRefs({ values }: { values: unknown }) {
  if (values === undefined) return undefined;
  if (!Array.isArray(values) || values.length > maxChatFiles ||
    values.some((value) => typeof value !== 'string' || !chatFileReference.test(value))) {
    throw new Error('Invalid chat attachment references.');
  }
  return [...new Set<string>(values)];
}

function readStart({ input }: { input: Partial<ChatStart> | null }): ChatStart {
  if (!input) throw new Error('Enter a chat message.');
  const requestId = readId({ value: input.requestId });
  const prompt = readPrompt({ value: input.prompt });
  const selection = readAgentSelection({ input });
  if (!selection) throw new Error('Choose a supported agent and model.');
  const activeViewId = z.uuid().optional().parse(input.activeViewId);
  return {
    requestId, prompt, ...selection, attachmentRefs: validatedAttachmentRefs({ values: input.attachmentRefs }),
    workspace: workspaceContext.optional().parse(input.workspace),
    ...(activeViewId === undefined ? {} : { activeViewId }),
    ...(input.conversationId === undefined ? {} : { conversationId: readId({ value: input.conversationId }) }),
    ...(input.messageId === undefined ? {} : { messageId: readId({ value: input.messageId }) }),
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

async function prepareChatAttachments({ input, conversationId, files }: {
  input: ChatStart; conversationId: string; files?: ChatFiles;
}) {
  const references = input.attachmentRefs ?? [];
  if (!references.length) return;
  if (!files) throw new Error('The Library is unavailable.');
  return files.prepare({ conversationId, references, agentId: input.agentId });
}

async function prepareConversationTurn({ input, conversations, runs, files }: {
  input: ChatStart; conversations: ChatIpcPorts['conversations']; runs?: ChatRunStore; files?: ChatFiles;
}) {
  const conversationId = input.conversationId ?? (await conversations.create({})).id;
  runs?.protect?.({ requestId: input.requestId, id: conversationId });
  const messageId = input.messageId ?? randomUUID();
  const messages = await conversations.loadMessages({ conversationId });
  const retryIndex = messages.findIndex(({ id }) => id === messageId);
  const history = retryIndex === -1 ? messages : messages.slice(0, retryIndex);
  const prompt = promptWithHistory({ prompt: input.prompt, history });
  const prepared = await prepareChatAttachments({ input, conversationId, files });
  try {
    await conversations.saveMessage({ conversationId, message: { id: messageId, role: 'user', content: input.prompt, attachments: prepared?.files } });
    const referenceText = prepared ? '\n\nFiles attached by the user (names and references):\n' + JSON.stringify(prepared.details) : '';
    const surfaces = existingSurfaceContext({ history });
    const priorAttachments = recentAttachmentRefs({ history });
    return { conversationId, prompt: prompt + priorAttachments.prompt + referenceText + surfaces.prompt,
      prepared, priorAttachments, surfaces: surfaces.snapshots };
  } catch (error) {
    await prepared?.dispose();
    throw error;
  }
}

function existingSurfaceContext({ history }: { history: Awaited<ReturnType<ChatIpcPorts['conversations']['loadMessages']>> }) {
  const surfaces = surfaceSnapshots({ messages: history });
  const recent = surfaces.slice(-4).map(({ surfaceId, components }) =>
    JSON.stringify(components).length <= 8_000 ? { surfaceId, components } : { surfaceId });
  const prompt = recent.length ? '\n\nExisting A2UI surfaces (reuse the surfaceId for edits):\n' + JSON.stringify(recent) : '';
  return { prompt, snapshots: surfaces };
}

function recentAttachmentRefs({ history }: { history: Awaited<ReturnType<ChatIpcPorts['conversations']['loadMessages']>> }) {
  const attachments = history.slice(-16).flatMap((message) => message.role === 'user' ? message.attachments ?? [] : [])
    .filter(({ path }) => chatFileReference.test(path)).slice(-24);
  const prompt = attachments.length ? '\n\nFiles previously attached in this conversation:\n' +
    JSON.stringify(attachments.map(({ path, name }) => ({ reference: path, name }))) : '';
  return { prompt, ids: attachments.map(({ path }) => path.slice(4)) };
}

type PreparedTurn = Awaited<ReturnType<typeof prepareConversationTurn>>;

type PushChatEvent = (event: ChatEvent) => void;

function chatTurnOptions({ input, conversationId, prepared, surfaces, priorAttachments, push }: { input: ChatStart; push: PushChatEvent } & PreparedTurn) {
  const { model, reasoning } = input;
  const attachedFileIds = [...priorAttachments.ids, ...(prepared?.details.map(({ reference }) => reference.slice(4)) ?? [])];
  const pdfFileIds = [...pdfIdsInMessage({ prompt: input.prompt }),
    ...(prepared?.details.filter(({ mime }) => mime === 'application/pdf').map(({ reference }) => reference.slice(4)) ?? [])];
  const selectWorkspaceSection = (section: string) => push({ requestId: input.requestId, kind: 'workspace-section', section });
  return { conversationId, ...(model === undefined ? {} : { model }), ...(reasoning === undefined ? {} : { reasoning }),
    attachments: prepared?.attachments, scope: { externalWritesAllowed: false, workspace: input.workspace, selectWorkspaceSection, ...(input.activeViewId ? { activeViewId: input.activeViewId } : {}), libraryChatId: conversationId, pdfFileIds, attachedFileIds, surfaces, documentRefs: documentReferences({ prompt: input.prompt }), memoryQuery: input.prompt, toolProfile: desktopToolProfile({ id: input.agentId }) } };
}

async function launchChatTurn({ chat, input, conversations, runs, files, push }: {
  chat: DesktopChat; input: ChatStart; conversations: ChatIpcPorts['conversations']; runs?: ChatRunStore; files?: ChatFiles; push: PushChatEvent;
}) {
  const turn = await prepareConversationTurn({ input, conversations, runs, files });
  const { conversationId, prompt, prepared } = turn;
  try {
    const active = input.activeViewId ? '\n\nActive saved view ID for this turn (inspect with view.get before editing): ' + input.activeViewId : '';
    const { runId } = await chat.host.startTurn({ prompt: prompt + active, agentId: input.agentId }, chatTurnOptions({ input, ...turn, push }));
    return { runId, conversationId, dispose: prepared?.dispose };
  } catch (error) {
    await prepared?.dispose();
    throw error;
  }
}

async function startChat({ chat, conversations, runs, files, event, input, turn, clear, push }: {
  chat: DesktopChat; conversations: ChatIpcPorts['conversations']; runs?: ChatRunStore; files?: ChatFiles; event: IpcMainInvokeEvent; input: ChatStart; turn: ActiveTurn;
  clear: () => void; push: (message: ChatEvent) => void;
}): Promise<{ runId: string }> {
  const { host } = chat;
  const { sender } = event;
  const { agentId } = input;
  if (!chat.isAgentInstalled({ id: agentId })) throw new Error('The selected agent is no longer installed. Rescan PATH.');
  if (sender.isDestroyed()) throw new Error('The assistant window closed.');
  await runs?.drain();
  const { runId, conversationId, dispose } = await launchChatTurn({ chat, conversations, runs, input, files, push });
  turn.runId = runId;
  const cancel = () => host.lifecycle.cancel({ runId, reason: 'The assistant window closed.' });
  const destroyed = () => { void cancel().catch((error: unknown) => console.error('[difm] Could not stop the agent', error)); };
  if (sender.isDestroyed()) destroyed();
  else sender.once('destroyed', destroyed);
  const release = () => {
    sender.removeListener('destroyed', destroyed);
    void dispose?.().catch(logChatWriteError);
    clear();
  };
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
      return await startChat({ chat, conversations: ports.conversations, files: ports.files, event, input, turn, clear,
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
  const list = async () => { await ports.historyReady; return conversations.list({}); };
  const create = async () => { await ports.historyReady; return conversations.create({}); };
  const load = async (input: { conversationId: string }) => { await ports.historyReady; return conversations.loadMessages(input); };
  const rename = async (input: { id: string; title: string }) => { await ports.historyReady; return conversations.rename(input); };
  const chatId = z.string().regex(/^[\w-]{1,80}$/u);
  const conversation = z.strictObject({ conversationId: chatId });
  const title = z.strictObject({ id: chatId, title: z.string().trim().min(1).max(MAX_CONVERSATION_TITLE_LENGTH) });
  const { registry } = ports;
  if (registry) {
    registerAction(registry, { id: 'chat.list', input: emptyInput, risk: 'read', description: 'List chat conversation titles and IDs.', apply: list });
    registerAction(registry, { id: 'chat.create', input: emptyInput, risk: 'local-reversible', description: 'Create an empty conversation.', apply: create });
    registerAction(registry, { id: 'chat.history', input: conversation, risk: 'read', description: 'Read conversation messages. Chat can read its current conversation.',
      apply: (input, { actor, scope }) => {
        if (actor === 'agent' && input.conversationId !== scope) throw new Error('Only the current chat is available.');
        return load(input);
      } });
    registerAction(registry, { id: 'chat.rename', input: title, risk: 'local-reversible', description: 'Rename a chat conversation.', apply: rename });
  }
  ipcMain.handle(CHAT_CHANNELS.listConversations, (event) => {
    assertChatSender({ event, ports });
    return registry ? registry.invoke('chat.list', {}, userCall()) : list();
  });
  ipcMain.handle(CHAT_CHANNELS.createConversation, (event) => {
    assertChatSender({ event, ports });
    return registry ? registry.invoke('chat.create', {}, userCall()) : create();
  });
  ipcMain.handle(CHAT_CHANNELS.loadConversation, (event, input: unknown) => {
    assertChatSender({ event, ports });
    return registry ? registry.invoke('chat.history', input, userCall()) : load(conversation.parse(input));
  });
  ipcMain.handle(CHAT_CHANNELS.renameConversation, (event, input: unknown) => {
    assertChatSender({ event, ports });
    return registry ? registry.invoke('chat.rename', input, userCall()) : rename(title.parse(input));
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
