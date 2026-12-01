import { z } from 'zod';
import { emptyInput, registerAction } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import { randomUUID } from 'node:crypto';
import { buildTranscript, MAX_CONVERSATION_TITLE_LENGTH } from '@jini-ai/chat';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { CHAT_CHANNELS, MAX_CHAT_PROMPT_LENGTH, type ChatEvent, type ChatStart } from '../contracts/bridge.ts';
import { documentReferences } from '../contracts/notes.ts';
import { chatFileReference, maxChatFiles } from '../contracts/chat-files.ts';
import { referenceContext, type ChatReferences } from './chat-references.ts';
import type { ChatFiles } from './chat-files.ts';
import { surfaceSnapshots } from '../contracts/chat-ui-events.ts';
import { pdfIdsInMessage } from '../contracts/pdf.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import { sessionFromEvent, type ChatRunStore, type RunLink } from './chat-runs.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import { desktopToolProfile } from './desktop-agent-turn-policy.ts';
import { readAgentSelection, type createAgentSelectionStore } from './desktop-agent-selection.ts';
import type { startDesktopInventory } from './desktop-inventory-cache.ts';
import type { Reply } from './chat-run-projection.ts';
import { streamChatRun } from './chat-run-stream.ts';
import { workspaceContext } from '../contracts/workspace-context.ts';

interface ChatIpcPorts {
  ipcMain: Pick<IpcMain, 'handle'>;
  registry?: DesktopRegistry;
  ready: Promise<DesktopChat>;
  files?: ChatFiles;
  references?: ChatReferences;
  modelsReady?: ReturnType<typeof startDesktopInventory>['modelsReady'];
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
  stop?: (reason: string) => void;
  disconnected?: boolean;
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

async function prepareChatAttachments({ input, conversationId, files, approved }: {
  input: ChatStart; conversationId: string; files?: ChatFiles; approved: string[];
}) {
  const references = input.attachmentRefs ?? [];
  if (!references.length && !approved.length) return;
  if (!files) throw new Error('The Library is unavailable.');
  return files.prepare({ conversationId, references, approved, agentId: input.agentId });
}

type ChatTurnPorts = Pick<ChatIpcPorts, 'conversations' | 'runs' | 'files' | 'references'>;

function previousMessages({ messages, messageId }: {
  messages: Awaited<ReturnType<ChatIpcPorts['conversations']['loadMessages']>>; messageId: string;
}) {
  const index = messages.findIndex(({ id }) => id === messageId);
  return index === -1 ? messages : messages.slice(0, index);
}

async function prepareConversationTurn({ input, conversations, runs, files, references }: ChatTurnPorts & { input: ChatStart }) {
  const conversationId = input.conversationId ?? (await conversations.create({})).id;
  runs?.protect?.({ requestId: input.requestId, id: conversationId });
  const messageId = input.messageId ?? randomUUID();
  const history = previousMessages({ messages: await conversations.loadMessages({ conversationId }), messageId });
  const prompt = promptWithHistory({ prompt: input.prompt, history });
  const approved = referenceContext({ references: references?.get({ conversationId }) ?? [] });
  const prepared = await prepareChatAttachments({ input, conversationId, files, approved: approved.files });
  try {
    await conversations.saveMessage({ conversationId, message: { id: messageId, role: 'user', content: input.prompt, attachments: prepared?.files } });
    const referenceText = attachmentContext(prepared);
    const surfaces = existingSurfaceContext({ history });
    const priorAttachments = recentAttachmentRefs({ history });
    return { conversationId, prompt: prompt + priorAttachments.prompt + referenceText + approved.prompt + surfaces.prompt,
      messageId, prepared, priorAttachments, approved, surfaces: surfaces.snapshots };
  } catch (error) {
    await prepared?.dispose();
    throw error;
  }
}

function attachmentContext(prepared: Awaited<ReturnType<typeof prepareChatAttachments>>) {
  return prepared?.details.length ? '\n\nFiles attached by the user (names and references):\n' + JSON.stringify(prepared.details) : '';
}

function existingSurfaceContext({ history }: { history: Awaited<ReturnType<ChatIpcPorts['conversations']['loadMessages']>> }) {
  const surfaces = surfaceSnapshots({ messages: history });
  const recent = surfaces.slice(-4).map(({ surfaceId, components }) =>
    JSON.stringify(components).length <= 8_000 ? { surfaceId, components } : { surfaceId });
  const prompt = recent.length ? '\n\nExisting A2UI surfaces (reuse the surfaceId for edits):\n' + JSON.stringify(recent) : '';
  return { prompt, snapshots: surfaces };
}

function recentAttachmentRefs({ history }: { history: Awaited<ReturnType<ChatIpcPorts['conversations']['loadMessages']>> }) {
  const files = history.flatMap((message) => message.role === 'user' ? message.attachments ?? [] : []);
  const unique = new Map(files.filter(({ path }) => chatFileReference.test(path)).map((item) => [item.path, item]));
  const attachments = [...unique.values()];
  const prompt = attachments.length ? '\n\nFiles previously attached in this conversation:\n' +
    JSON.stringify(attachments.slice(-24).map(({ path, name }) => ({ reference: path, name }))) : '';
  return { prompt, ids: attachments.map(({ path }) => path.slice(4)) };
}

type PreparedTurn = Awaited<ReturnType<typeof prepareConversationTurn>>;

type PushChatEvent = (event: ChatEvent) => void;

function chatTurnOptions({ input, conversationId, prepared, surfaces, priorAttachments, approved, push }: { input: ChatStart; push: PushChatEvent } & PreparedTurn) {
  const { model, reasoning } = input;
  const attachedFileIds = [...priorAttachments.ids, ...(prepared?.details.map(({ reference }) => reference.slice(4)) ?? [])];
  const approvedFileIds = approved.files.map((ref) => ref.slice(4));
  const pdfFileIds = [...approved.pdfFileIds, ...pdfIdsInMessage({ prompt: input.prompt }),
    ...(prepared?.details.filter(({ mime }) => mime === 'application/pdf').map(({ reference }) => reference.slice(4)) ?? [])];
  const selectWorkspaceSection = (section: string) => push({ requestId: input.requestId, kind: 'workspace-section', section });
  return { conversationId, ...(model === undefined ? {} : { model }), ...(reasoning === undefined ? {} : { reasoning }),
    attachments: prepared?.attachments, scope: { externalWritesAllowed: false, workspace: input.workspace, selectWorkspaceSection, ...(input.activeViewId ? { activeViewId: input.activeViewId } : {}), libraryChatId: conversationId, pdfFileIds, attachedFileIds, approvedFileIds, surfaces, documentRefs: [...approved.documentRefs, ...documentReferences({ prompt: input.prompt })], memoryQuery: input.prompt, toolProfile: desktopToolProfile({ id: input.agentId }) } };
}

function saveReply({ link, reply, runs, conversations }: Pick<ChatTurnPorts, 'conversations' | 'runs'> & { link: RunLink; reply: Reply }) {
  if (runs) return runs.finish({ link, reply });
  const { conversationId, agentId, messageId } = link;
  const { content, events, status } = reply;
  return conversations.saveMessage({ conversationId, message: {
    id: messageId, role: 'assistant', content, runStatus: status, agentId, ...(events.length ? { events } : {}),
  } });
}

function interruptedReply(message: string): Reply {
  return { content: '', status: 'failed', events: [{ kind: 'status', code: 'run_terminal', label: message }] };
}

function bindChatStop({ lifecycle, runId, turn, sender }: {
  lifecycle: DesktopChat['host']['lifecycle']; runId: string; turn: ActiveTurn; sender: WebContents;
}) {
  const controller = new AbortController();
  const cancel = (reason: string) => lifecycle.cancel({ runId, reason }).catch(logChatWriteError);
  turn.stop = (reason) => {
    if (controller.signal.aborted) return;
    controller.abort();
    void cancel(reason);
  };
  const closed = () => {
    turn.disconnected = true;
    turn.stop?.('The assistant window closed or reloaded.');
  };
  if (sender.isDestroyed()) closed();
  else {
    sender.once('destroyed', closed);
    sender.once('did-start-loading', closed);
  }
  return {
    signal: controller.signal, cancel,
    close: () => {
      sender.removeListener('destroyed', closed);
      sender.removeListener('did-start-loading', closed);
    },
  };
}

type StartChatPorts = ChatTurnPorts & {
  chat: DesktopChat; event: IpcMainInvokeEvent; input: ChatStart; turn: ActiveTurn;
  clear: () => void; push: PushChatEvent;
};

async function attachChatRun({ chat, input, turn, event, clear, push, runs, conversations, link, dispose }: StartChatPorts & {
  link: RunLink; dispose?: () => Promise<void>;
}) {
  const { lifecycle } = chat.host;
  const { runId, conversationId, agentId } = link;
  turn.runId = runId;
  const stop = bindChatStop({ lifecycle, runId, turn, sender: event.sender });
  const release = () => {
    stop.close();
    clear();
    void dispose?.().catch(logChatWriteError);
  };
  const finish = async (reply: Reply, forced: boolean) => {
    try { await saveReply({ link, reply, runs, conversations }); }
    finally {
      if (forced) {
        // The host owns the terminal reply even if the driver has not finished its cleanup.
        const status = reply.status === 'canceled' ? 'cancelled' : reply.status;
        void stop.cancel('DIFM settled the reply.').then(() => chat.finishRun({ runId, status, code: null,
          signal: null, resumable: false })).catch(logChatWriteError);
      }
      release();
    }
  };
  try {
    await streamChatRun({ lifecycle, runId, requestId: input.requestId, agentId, push, stopSignal: stop.signal, finish,
      observe: (event) => {
        const sessionId = sessionFromEvent({ event });
        if (sessionId) void runs?.reportSession({ conversationId, agentId, sessionId }).catch(logChatWriteError);
      },
    });
  } catch (error) {
    await finish(interruptedReply('Could not subscribe to the assistant reply. You can retry your message.'), true);
    throw error;
  }
}

async function launchPreparedTurn({ chat, input, runs, conversations, event, push }: StartChatPorts, prepared: PreparedTurn) {
  const { conversationId, prompt, messageId } = prepared;
  const { agentId, activeViewId } = input;
  const pendingId = `pending-${randomUUID()}`;
  const draft = { runId: pendingId, conversationId, messageId: `reply-${messageId}`, agentId };
  try {
    runs?.start(draft);
    if (event.sender.isDestroyed()) throw new Error('The assistant window closed.');
    const active = activeViewId ? '\n\nActive saved view ID for this turn (inspect with view.get before editing): ' + activeViewId : '';
    const { runId } = await chat.host.startTurn({ prompt: prompt + active, agentId }, chatTurnOptions({ input, ...prepared, push }));
    // The provisional entry still provides recovery if recording the returned run ID fails.
    try { runs?.bind({ pendingId, runId }); }
    catch (error) { logChatWriteError(error); }
    return { ...draft, runId, pendingId, messageId: runs || input.messageId ? draft.messageId : runId };
  } catch (error) {
    try { await saveReply({ link: draft, reply: interruptedReply('The assistant could not start. You can retry your message.'), runs, conversations }); }
    finally { void prepared.prepared?.dispose().catch(logChatWriteError); }
    throw error;
  }
}

async function startChat(ports: StartChatPorts): Promise<{ runId: string }> {
  const { chat, input, runs, event } = ports;
  if (!chat.isAgentInstalled({ id: input.agentId })) throw new Error('The selected agent is no longer installed. Rescan PATH.');
  if (event.sender.isDestroyed()) throw new Error('The assistant window closed.');
  await runs?.drain();
  const prepared = await prepareConversationTurn(ports);
  const link = await launchPreparedTurn(ports, prepared);
  await attachChatRun({ ...ports, link, dispose: prepared.prepared?.dispose });
  return { runId: link.runId };
}

function logChatWriteError(error: unknown) {
  console.error('[difm] Could not save the assistant reply', error);
}

function pushToFrame({ event, ports, message }: { event: IpcMainInvokeEvent; ports: ChatIpcPorts; message: ChatEvent }): void {
  const { sender, senderFrame } = event;
  if (sender.isDestroyed() || !senderFrame || senderFrame.detached || senderFrame !== sender.mainFrame) return;
  if (!ports.isTrustedFrame({ frameUrl: senderFrame.url })) return;
  try { sender.send(CHAT_CHANNELS.event, message); }
  catch { console.warn('[difm] The chat window closed before receiving an event.'); }
}

function registerTurnIpc(ports: ChatIpcPorts) {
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
      ports.runs?.unprotect?.({ requestId: input.requestId });
      settle();
    };
    try {
      const [chat] = await Promise.all([ports.ready, ports.modelsReady?.()]);
      return await startChat({ ...ports, chat, event, input, turn, clear, push: (message) => pushToFrame({ event, ports, message }) });
    } catch (error) {
      clear();
      throw error;
    }
  });
  ports.ipcMain.handle(CHAT_CHANNELS.stop, async (event, input: { runId?: unknown } | null) => {
    assertChatSender({ event, ports });
    const turn = active;
    if (!turn?.runId || turn.sender !== event.sender || turn.runId !== input?.runId) return;
    turn.stop?.('Stopped by the user.');
    await turn.settled;
  });
  return async () => {
    if (active?.disconnected || active?.sender.isDestroyed()) await active.settled;
  };
}

export function registerChatIpc(ports: ChatIpcPorts): void {
  const waitForDisconnect = registerTurnIpc(ports);
  registerAgentPickerIpc(ports);
  registerConversationIpc(ports, waitForDisconnect);
}

function registerConversationIpc(ports: ChatIpcPorts, waitForDisconnect: () => Promise<void>): void {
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
  ipcMain.handle(CHAT_CHANNELS.listConversations, async (event) => {
    assertChatSender({ event, ports });
    await waitForDisconnect();
    return registry ? registry.invoke('chat.list', {}, userCall()) : list();
  });
  ipcMain.handle(CHAT_CHANNELS.createConversation, (event) => {
    assertChatSender({ event, ports });
    return registry ? registry.invoke('chat.create', {}, userCall()) : create();
  });
  ipcMain.handle(CHAT_CHANNELS.loadConversation, async (event, input: unknown) => {
    assertChatSender({ event, ports });
    await waitForDisconnect();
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
