import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import type { AGUIEvent, RunAgentInput } from '@ag-ui/core';
import { RunAgentInputSchema } from '@ag-ui/core/schemas';
import { resolveAgUiRunInput } from '@jini-ai/chat/server/ag-ui/run-input';
import { redactSecrets } from '@jini-ai/core';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import { translateRunAgentPayload } from '@jini-ai/chat/core/run-events';
import { buildTranscript, MAX_CONVERSATION_TITLE_LENGTH, type ChatMessage } from '@jini-ai/chat';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { CHAT_CHANNELS, MAX_CHAT_PROMPT_LENGTH, type AgentSelection } from '../contracts/bridge.ts';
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
import { type ChatAgUiRequest, isAgUiTerminal } from '../contracts/chat-ag-ui.ts';
import { ChatAgUiTurn } from './chat-ag-ui-turn.ts';
import { type ChatAgUiApprovals, type ChatApproval } from './chat-ag-ui-approvals.ts';

type ChatStart = AgentSelection & { requestId: string; conversationId: string; messageId: string; prompt: string; attachmentRefs?: string[]; activeViewId?: string };

interface ChatIpcPorts {
  ipcMain: Pick<IpcMain, 'handle'>;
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

function readStart({ input, selection }: { input: RunAgentInput; selection: ChatIpcPorts['selection'] }): ChatStart {
  const run = resolveAgUiRunInput({ body: input, maxHistoryMessages: 1, ids: { newId: randomUUID } });
  const user = input.messages.at(-1);
  if (!run || user?.role !== 'user') throw new Error('Send a user message.');
  const props = input.forwardedProps as Record<string, unknown> | undefined | null;
  const selected = run.agentId === undefined ? selection.read() : readAgentSelection({ input: props });
  if (!selected) throw new Error('Choose a supported agent and model.');
  const activeViewId = z.uuid().optional().parse(props?.activeViewId);
  return {
    ...(activeViewId === undefined ? {} : { activeViewId }),
    requestId: readId({ value: input.runId }), conversationId: readId({ value: input.threadId }),
    messageId: readId({ value: user.id }), prompt: readPrompt({ value: run.messages.at(-1)?.content }),
    ...selected, attachmentRefs: validatedAttachmentRefs({ values: props?.attachmentRefs }),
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
  const { conversationId, messageId } = input;
  runs?.protect?.({ requestId: input.requestId, id: conversationId });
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

function chatTurnOptions({ input, conversationId, prepared, surfaces, priorAttachments }: { input: ChatStart } & PreparedTurn) {
  const { model, reasoning } = input;
  const attachedFileIds = [...priorAttachments.ids, ...(prepared?.details.map(({ reference }) => reference.slice(4)) ?? [])];
  const pdfFileIds = [...pdfIdsInMessage({ prompt: input.prompt }),
    ...(prepared?.details.filter(({ mime }) => mime === 'application/pdf').map(({ reference }) => reference.slice(4)) ?? [])];
  return { conversationId, ...(model === undefined ? {} : { model }), ...(reasoning === undefined ? {} : { reasoning }),
    attachments: prepared?.attachments, scope: { externalWritesAllowed: false, ...(input.activeViewId ? { activeViewId: input.activeViewId } : {}), libraryChatId: conversationId, pdfFileIds, attachedFileIds, surfaces, documentRefs: documentReferences({ prompt: input.prompt }), memoryQuery: input.prompt, toolProfile: desktopToolProfile({ id: input.agentId }) } };
}

async function launchChatTurn({ chat, input, conversations, runs, files }: {
  chat: DesktopChat; input: ChatStart; conversations: ChatIpcPorts['conversations']; runs?: ChatRunStore; files?: ChatFiles;
}) {
  const turn = await prepareConversationTurn({ input, conversations, runs, files });
  const { conversationId, prompt, prepared } = turn;
  try {
    const active = input.activeViewId ? '\n\nActive saved view ID for this turn (inspect with view.get before editing): ' + input.activeViewId : '';
    const { runId } = await chat.host.startTurn({ prompt: prompt + active, agentId: input.agentId }, chatTurnOptions({ input, ...turn }));
    return { runId, conversationId, dispose: prepared?.dispose };
  } catch (error) {
    await prepared?.dispose();
    throw error;
  }
}

function deliverAgentEvent({ event, turn }: { event: RunProtocolEvent; turn: ChatAgUiTurn }) {
  if (event.kind !== 'agent' || ['text_delta', 'a2ui', 'mcp-ui'].includes(event.payload.type)) return;
  const translated = translateRunAgentPayload({ payload: event.payload });
  if (translated && translated.kind !== 'raw') turn.project(translated);
}

async function streamChat({ chat, turn, input, ports, runId, conversationId }: {
  chat: DesktopChat; turn: ChatAgUiTurn; input: ChatStart; ports: ChatIpcPorts; runId: string; conversationId: string;
}) {
  const { runs, conversations } = ports;
  const link = { runId, conversationId, messageId: turn.messageId!, agentId: input.agentId };
  runs?.start(link);
  let resolve!: (outcome: Parameters<ChatAgUiTurn['finish']>[0]) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Parameters<ChatAgUiTurn['finish']>[0]>((done, fail) => { resolve = done; reject = fail; });
  await streamChatRun({ lifecycle: chat.host.lifecycle, runId, agentId: input.agentId,
    push: (event) => turn.project(event),
    observe: (event) => {
      const sessionId = sessionFromEvent({ event });
      if (sessionId) void runs?.reportSession({ conversationId, agentId: input.agentId, sessionId }).catch(logChatWriteError);
      deliverAgentEvent({ event, turn });
    },
    finish: (reply) => {
      const saved = runs ? runs.finish({ link, reply }) : conversations.saveMessage({ conversationId, message: {
        id: link.messageId, role: 'assistant', content: reply.content, agentId: input.agentId, runStatus: reply.status, events: reply.events,
      } });
      void Promise.resolve(saved).then(() => {
        const notice = reply.events.find((entry) => entry.kind === 'status');
        resolve({ status: reply.status, ...(notice ? { message: notice.label } : {}) });
      }, reject);
    },
  });
  return promise;
}

function logChatWriteError(error: unknown) {
  console.error('[difm] Could not save the assistant reply', error);
}

async function executeChat({ ports, input, turn, signal }: { ports: ChatIpcPorts; input: ChatStart; turn: ChatAgUiTurn; signal: AbortSignal }) {
  const chat = await ports.ready;
  if (!chat.isAgentInstalled({ id: input.agentId })) throw new Error('The selected agent is no longer installed. Rescan PATH.');
  await ports.runs?.drain();
  signal.throwIfAborted();
  if (turn.owner === 'external') await ports.conversations.ensure({ id: input.conversationId });
  const { runId, conversationId, dispose } = await launchChatTurn({ chat, ...ports, input });
  turn.daemonRunId = runId;
  const cancel = () => chat.host.lifecycle.cancel({ runId, reason: 'Stopped by the user.' });
  const abort = () => { void cancel().catch(logChatWriteError); };
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  try {
    return await streamChat({ chat, turn, input, ports, runId, conversationId });
  } catch (error) {
    await cancel();
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    await dispose?.().catch(logChatWriteError);
  }
}

type ActiveRun = { turn: ChatAgUiTurn; cancel: AbortController };
type Address = { runId: string; owner: string };

export class ChatAgUi {
  readonly #ports: ChatIpcPorts;
  readonly #approvals: ChatAgUiApprovals;
  readonly #stopped = new Set<string>();
  #active?: ActiveRun;
  #last?: ChatAgUiTurn;

  constructor({ ports, approvals }: { ports: ChatIpcPorts; approvals: ChatAgUiApprovals }) {
    this.#ports = ports;
    this.#approvals = approvals;
  }

  #find({ runId, owner }: Address) {
    return [this.#active?.turn, this.#last].find((turn) => turn?.runId === runId && turn.owner === owner);
  }

  #start({ input, owner }: { input: RunAgentInput; owner: string }) {
    if (this.#active) throw new Error('The assistant is still finishing the previous reply.');
    if (this.#stopped.delete(owner + ':' + input.runId)) throw new Error('Stopped by the user.');
    const ports = this.#ports;
    const launch = readStart({ input, selection: ports.selection });
    const turn = new ChatAgUiTurn({ runId: launch.requestId, threadId: launch.conversationId, owner });
    const scopedLaunch = owner === 'external'
      ? { ...launch, conversationId: 'ag-ui-' + createHash('sha256').update(launch.conversationId).digest('hex'), activeViewId: undefined }
      : launch;
    turn.messageId = `reply-${launch.messageId}`;
    const cancel = new AbortController();
    this.#active = { turn, cancel };
    ports.runs?.protect?.({ requestId: launch.requestId, id: scopedLaunch.conversationId });
    turn.settled = executeChat({ ports, input: scopedLaunch, turn, signal: cancel.signal }).catch((error: unknown) => ({
      status: cancel.signal.aborted ? 'canceled' as const : 'failed' as const,
      ...(error instanceof Error ? { message: redactSecrets({ input: error.message }) } : {}),
    })).then((result) => {
      ports.runs?.unprotect?.({ requestId: launch.requestId });
      this.#last = turn;
      this.#active = undefined;
      turn.finish(result);
    });
    return turn;
  }

  open({ raw, owner, sink }: { raw: unknown; owner: string; sink: (event: AGUIEvent) => void }) {
    const parsed = RunAgentInputSchema.parse(raw) as RunAgentInput;
    if (parsed.resume?.length) return this.#approvals.resume({ input: parsed, owner }).follow({ sink, replay: false });
    if (parsed.parentRunId) {
      const found = this.#find({ runId: parsed.parentRunId, owner });
      if (!found || found.threadId !== parsed.threadId) throw new Error('This reply is no longer available.');
      return found.follow({ sink, replay: true });
    }
    const turn = this.#find({ runId: parsed.runId, owner }) ?? this.#start({ input: parsed, owner });
    if (turn.threadId !== parsed.threadId) throw new Error('The run belongs to another conversation.');
    return turn.follow({ sink, replay: true });
  }

  async stop({ runId, owner }: Address) {
    const turn = this.#find({ runId, owner });
    const active = this.#active;
    if (active && active.turn === turn) {
      active.cancel.abort();
      return active.turn.settled;
    }
    if (!turn) {
      if (this.#stopped.size >= 32) this.#stopped.delete(this.#stopped.values().next().value!);
      this.#stopped.add(owner + ':' + runId);
    }
  }

  async load({ conversationId }: { conversationId: string }): Promise<ChatMessage[]> {
    const turn = this.#active?.turn;
    const messages = [...await this.#ports.conversations.loadMessages({ conversationId })];
    if (turn?.owner === 'app' && turn.threadId === conversationId && turn.messageId &&
      !messages.some(({ id }) => id === turn.messageId)) {
      messages.push({ id: turn.messageId, role: 'assistant', content: '', runId: turn.runId, runStatus: 'running' });
    }
    return messages;
  }

  approve({ daemonRunId, ...request }: ChatApproval & { daemonRunId: string }) {
    const turn = this.#active?.turn;
    if (turn?.daemonRunId === daemonRunId) return this.#approvals.request({ ...request, turn });
  }
}

export function registerChatIpc(ports: ChatIpcPorts, agUi: ChatAgUi): void {
  const readers = new Map<string, { sender: WebContents; detach: () => void }>();
  const owner = 'app';
  ports.ipcMain.handle(CHAT_CHANNELS.start, async (event, request: ChatAgUiRequest) => {
    assertChatSender({ event, ports });
    const deliveryId = readId({ value: request?.deliveryId });
    if (readers.has(deliveryId)) throw new Error('This chat reader already exists.');
    const { sender, senderFrame } = event;
    let detach: (() => void) | undefined;
    let ended = false;
    const close = () => {
      ended = true;
      detach?.();
      readers.delete(deliveryId);
      sender.removeListener('destroyed', close);
    };
    detach = agUi.open({ raw: request.input, owner, sink: (frame) => {
      if (!sender.isDestroyed() && senderFrame === sender.mainFrame && !senderFrame?.detached) {
        sender.send(CHAT_CHANNELS.event, { deliveryId, event: frame });
      }
      if (isAgUiTerminal(frame)) close();
    } });
    if (ended) detach();
    else {
      readers.set(deliveryId, { sender, detach: close });
      sender.once('destroyed', close);
    }
  });
  ports.ipcMain.handle(CHAT_CHANNELS.detach, async (event, input: { deliveryId?: unknown } | null) => {
    assertChatSender({ event, ports });
    const reader = readers.get(readId({ value: input?.deliveryId }));
    if (reader?.sender === event.sender) reader.detach();
  });
  ports.ipcMain.handle(CHAT_CHANNELS.stop, async (event, input: { runId?: unknown } | null) => {
    assertChatSender({ event, ports });
    return agUi.stop({ runId: readId({ value: input?.runId }), owner });
  });
  registerAgentPickerIpc(ports);
  registerConversationIpc(ports, agUi);
}

function registerConversationIpc(ports: ChatIpcPorts, agUi: ChatAgUi): void {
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
    const conversationId = readId({ value: input?.conversationId });
    return agUi.load({ conversationId });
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
