import { chatIdleEventName } from '@difm/contracts';
import type { ChatMessage } from '@jini-ai/chat';
import { EventType } from '@ag-ui/core';
import {
  ChatSession, renderTurnHistory, type ChatStart, type ChatAgUiApprovals, type ChatFiles, sessionFromEvent,
  type ChatRunStore, type RunLink, projectCredentialCard, type Reply, streamChatRun, chatAgentPluginTurn, describeChatLaunchFailure, describeExpectedChatFailure,
} from './composition/bridges/chat-adapters.ts';
import type { DeckExportFormat, SlideDeck } from '../contracts/slides.ts';
import type { ChatApprovalCards } from './composition/bridges/chat-adapters.ts';
import { fastApiId } from '../contracts/fast-api.ts';
import { CommandApprovalError } from '@difm/commands';
import type { DesktopRegistry } from './commands/service.ts';
import { geminiSetupError, requireGeminiTools } from './commands/gemini-tools.ts';
import { randomUUID } from 'node:crypto';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import { translateRunAgentPayload } from '@jini-ai/chat/core/run-events';
import type { AskChatApproval, AskChatChoice, ChatFailureReporter, PageContextSnapshot } from '@difm/contracts';
import { previousMessages, sessionKey, existingSurfaceContext, recentAttachmentRefs, turnPrompt, canRetryResume, runWithResume } from '@difm/chat';
import type { AgentSelection } from '../contracts/bridge.ts';
import { documentReferences } from '../contracts/notes.ts';
import { libraryReferences } from '../contracts/library.ts';
import { referenceContext, type ChatReferences } from './chat-references.ts';
import { pdfIdsInMessage } from '../contracts/pdf.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import { desktopToolProfile, usesDesktopBrowser, usesScopedChatMcp } from './desktop-agent-turn-policy.ts';
import { type createAgentSelectionStore } from './desktop-agent-selection.ts';
import { activeWorkspaceFiles } from './workspace-files.ts';
import type { ChatAgUiTurn } from './chat-ag-ui-turn.ts';
import type { AutoPluginTurn } from './composition/bridges/extensions-adapters.ts';
import type { CredentialRequests } from './composition/bridges/vault-chat.ts';
import { credentialPrincipalId } from './composition/bridges/vault-chat.ts';
import { engineGoneNotice } from './composition/bridges/chat-adapters.ts';

export interface ChatPorts {
  report?: ChatFailureReporter;
  canonicalPage?: (page: string) => string;
  /** The page as the assistant may see it; text from outside the app is left out. */
  assistantPage?: (page: PageContextSnapshot) => PageContextSnapshot;
  registry?: Pick<DesktopRegistry, 'invoke'>;
  ready: Promise<DesktopChat>;
  files?: ChatFiles;
  references?: ChatReferences;
  credentialRequests?: CredentialRequests;
  conversations: ChatDatabasePorts['conversations'];
  search?: ChatDatabasePorts['search'];
  runs?: ChatRunStore;
  historyReady?: Promise<unknown>;
  selection: ReturnType<typeof createAgentSelectionStore>;
  fastModelAvailable?: (model?: string) => boolean;
  /** Called after a chat turn finishes (not when stopped), so a chat goal can check its outcome. */
  turnSettled?: (input: { conversationId: string }) => void;
  /** Records that the person typed this message in the app, not a phone or paired channel. */
  typed?: (messageId: string) => void;
}

async function prepareChatAttachments({ input, conversationId, files, approved }: {
  input: ChatStart; conversationId: string; files?: ChatFiles; approved: string[];
}) {
  const references = input.attachmentRefs ?? [];
  if (!references.length && !approved.length) return;
  if (!files) throw new Error('The Library is unavailable.');
  return files.prepare({ conversationId, references, approved, agentId: input.agentId });
}

type ChatTurnPorts = Pick<ChatPorts, 'conversations' | 'runs' | 'files' | 'references' | 'typed'>;

/** Typed means written in the app's own composer: the mark alone is not enough from a phone or channel. */
const typedByPerson = (input: ChatStart, owner: string) => owner === 'app' && input.typed === true;
const commandByPerson = (input: ChatStart, owner: string) => owner === 'app' && input.ownCommand === true;

/** The person's message as it is kept: its files and folders show on it again after a reload. */
function userMessage(id: string, { prompt, secretRedaction, folders }: ChatStart, attachments?: ChatMessage['attachments']) {
  return { id, role: 'user' as const, content: prompt, attachments, secretRedaction, ...(folders?.length && { folders }) };
}

async function prepareConversationTurn({ input, conversations, files, references, typed, byPerson }: ChatTurnPorts & { input: ChatStart; byPerson: boolean }) {
  const conversationId = input.conversationId ?? (await conversations.create({})).id;
  const messageId = input.messageId ?? randomUUID();
  const history = previousMessages({ messages: await conversations.loadMessages({ conversationId }), messageId });
  const approved = referenceContext({ references: references?.get({ conversationId }) ?? [] });
  const prepared = await prepareChatAttachments({ input, conversationId, files, approved: approved.files });
  try {
    await conversations.saveMessage({ conversationId, message: userMessage(messageId, input, prepared?.files) });
    if (byPerson) typed?.(messageId);
    const referenceText = attachmentContext(prepared);
    const surfaces = existingSurfaceContext({ history });
    const priorAttachments = recentAttachmentRefs({ history });
    return { conversationId, messageId, history, referenceText, surfaceText: surfaces.prompt,
      prepared, priorAttachments, approved, surfaces: surfaces.snapshots };
  } catch (error) {
    await prepared?.dispose();
    throw error;
  }
}

function attachmentContext(prepared: Awaited<ReturnType<typeof prepareChatAttachments>>) {
  return prepared?.details.length ? '\n\nFiles attached by the user (names and references):\n' + JSON.stringify(prepared.details) : '';
}

type PreparedTurn = Awaited<ReturnType<typeof prepareConversationTurn>>;

function chatCanShareTab(turn: ChatAgUiTurn, agentId: string, model?: string): true | undefined {
  if (turn.owner === 'app' && usesDesktopBrowser({ id: agentId, model })) return true;
}

function pageForAssistant(assistantPage: ChatPorts['assistantPage'], page: PageContextSnapshot | undefined) {
  return page && assistantPage ? assistantPage(page) : page;
}

/** The live page can show text from outside the app, so its reply is projected before the assistant reads it. */
function assistantPageControl({ liveDocument }: ChatAgUiTurn, assistantPage: ChatPorts['assistantPage']): ChatAgUiTurn['liveDocument']['pageControl'] {
  return async (input, signal) => {
    const reply = await liveDocument.pageControl(input, signal);
    return { ...reply, snapshot: pageForAssistant(assistantPage, reply.snapshot) };
  };
}

function chatTurnOptions({ input, conversationId, prepared, surfaces, priorAttachments, approved, turn, agentPlugins, ask, choose, resumeSessionId, reportCommand, canonicalPage, assistantPage }: {
  input: ChatStart; turn: ChatAgUiTurn; agentPlugins?: AutoPluginTurn; ask?: AskChatApproval; choose?: AskChatChoice;
  canonicalPage?: ChatPorts['canonicalPage']; assistantPage?: ChatPorts['assistantPage'];
  resumeSessionId?: string; reportCommand: (id: string) => void;
} & PreparedTurn) {
  const { model, reasoning } = input;
  const selected = prepared?.details ?? [];
  const attachedFileIds = [...priorAttachments.ids, ...selected.map(({ reference }) => reference.slice(4))];
  const activeFiles = activeWorkspaceFiles(input.workspace);
  const approvedFileIds = approved.files.map((ref) => ref.slice(4));
  const pdfFileIds = [...activeFiles.pdf, ...approved.pdfFileIds, ...pdfIdsInMessage({ prompt: input.prompt }),
    ...selected.filter(({ mime }) => mime === 'application/pdf').map(({ reference }) => reference.slice(4))];
  const browserChat = chatCanShareTab(turn, input.agentId, model);
  const selectWorkspaceSection = (section: string) => turn.selectSection(section);
  return { conversationId, ...(model === undefined ? {} : { model }), ...(reasoning === undefined ? {} : { reasoning }),
    attachments: prepared?.attachments, scope: { externalWritesAllowed: false, browserChat, approveInChat: ask, chooseInChat: choose, assistantContext: input.assistantContext, activeOfficeId: input.activeOfficeId, workspace: input.workspace, selectWorkspaceSection, openPage: (page: string) => turn.openPage(canonicalPage?.(page) ?? page), reportCommand, resumeSessionId, ...(turn.owner === 'app' && { liveDocument: turn.liveDocument.request, saveLiveDocument: turn.liveDocument.save, renderDeck: turn.liveDocument.renderDeck, pageControl: assistantPageControl(turn, assistantPage), reloadPage: () => turn.reloadPage() }), ...(input.activeViewId ? { activeViewId: input.activeViewId } : {}), libraryChatId: conversationId, pdfFileIds, attachedFileIds, approvedFileIds, activeFileIds: activeFiles.library, surfaces, documentRefs: [...approved.documentRefs, ...documentReferences({ prompt: input.prompt }),
      ...libraryReferences({ prompt: input.prompt }), ...selected.map(({ reference }) => reference), ...approved.files], memoryQuery: input.prompt,
      skillGroupFromComposer: commandByPerson(input, turn.owner), typedByPerson: typedByPerson(input, turn.owner), toolProfile: desktopToolProfile({ id: input.agentId, model }), ...(agentPlugins ? { agentPlugins } : {}) } };
}

async function saveReply({ link, reply, runs, conversations, sessionId }: Pick<ChatTurnPorts, 'conversations' | 'runs'> & {
  link: RunLink; reply: Reply; sessionId?: string;
}) {
  if (runs) return runs.finish({ link, reply, sessionId });
  const { conversationId, agentId, messageId } = link;
  const { content, events, status } = reply;
  return conversations.saveMessage({ conversationId, message: {
    id: messageId, role: 'assistant', content, runStatus: status, agentId, ...(events.length ? { events } : {}),
  } });
}

function interruptedReply(message: string): Reply {
  return { content: '', status: 'failed', events: [{ kind: 'status', code: 'run_terminal', label: message }] };
}

function deliverAgentEvent({ event, turn }: { event: RunProtocolEvent; turn: ChatAgUiTurn }) {
  if (event.kind !== 'agent' || ['text_delta', 'a2ui', 'mcp-ui'].includes(event.payload.type)) return;
  const translated = translateRunAgentPayload({ payload: event.payload });
  if (translated && translated.kind !== 'raw') turn.project(translated);
}

/** The chat shows plain words for an unknown engine failure, so its cause goes to the local diagnostics. */
function reportEngineFailure(event: RunProtocolEvent, report?: ChatFailureReporter) {
  if (event.kind !== 'error') return;
  const { message, error, failure } = event.payload;
  const expected = describeExpectedChatFailure({ code: error?.code ?? failure?.code, details: error?.details, message });
  if (message && !expected) report?.({ operation: 'chat.run', error: new Error(message) });
}

type ChatAttempt = {
  chat: DesktopChat; input: ChatStart; ports: ChatPorts; turn: ChatAgUiTurn; signal: AbortSignal;
  agentPlugins?: ReturnType<typeof chatAgentPluginTurn>; ask?: AskChatApproval; choose?: AskChatChoice; prepared: PreparedTurn; key?: string; resumeSessionId?: string;
};

async function prepareGeminiTurn({ chat, input, ports, turn, ask, signal }: ChatAttempt) {
  if (input.agentId !== 'antigravity' || !chat.geminiToolsStatus) return;
  const state = await chat.geminiToolsStatus();
  if (state === 'setup-required' && !chat.evaluation && ask && ports.registry) {
    try {
      await ports.registry.invoke('agent.setupGeminiTools', {}, {
        actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: turn.runId, signal,
        chatScope: { externalWritesAllowed: false, approveInChat: ask },
      });
    } catch (error) {
      if (!(error instanceof CommandApprovalError)) throw error;
      signal.throwIfAborted();
      throw geminiSetupError('Gemini tools were not approved. Retry the message or open Settings → AI agent to set up the bridge.');
    }
    return;
  }
  requireGeminiTools(chat.geminiTools, state, chat.evaluation);
}

async function launchChatTurn(attempt: ChatAttempt, reportCommand: (id: string) => void) {
  const { chat, input, ports, turn, signal, prepared, key, resumeSessionId } = attempt;
  const { agentId } = input;
  const pendingId = 'pending-' + randomUUID();
  const draft = { runId: pendingId, conversationId: prepared.conversationId, messageId: turn.messageId!, agentId, sessionKey: key };
  try {
    ports.runs?.start(draft);
    signal.throwIfAborted();
    await prepareGeminiTurn(attempt);
    signal.throwIfAborted();
    const pageContext = pageForAssistant(ports.assistantPage, input.pageContext);
    const { runId } = await chat.host.startTurn({ prompt: turnPrompt({ ...input, pageContext }, prepared, renderTurnHistory, resumeSessionId), agentId },
      chatTurnOptions({ ...attempt, ...prepared, reportCommand, canonicalPage: ports.canonicalPage, assistantPage: ports.assistantPage }));
    try { ports.runs?.bind({ pendingId, runId }); }
    catch (error) { logChatWriteError(ports)(error); }
    return { ...draft, runId, pendingId };
  } catch (error) {
    // Settle the pending draft once. ChatSession publishes this same outcome to live readers.
    if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      await saveReply({ ...ports, link: draft, reply: { content: '', status: 'canceled', events: [] } });
      return { status: 'canceled' as const };
    }
    ports.report?.({ operation: 'chat.execute', error });
    const message = describeChatLaunchFailure(error, agentId);
    await saveReply({ ...ports, link: draft, reply: interruptedReply(message) });
    return { status: 'failed' as const, message };
  }
}

type AttemptOutcome = Parameters<ChatAgUiTurn['finish']>[0] | { retry: true };

function settleForcedRun({ chat, runId, reply, ports }: { chat: DesktopChat; runId: string; reply: Reply; ports: ChatPorts }) {
  const status = reply.status === 'canceled' ? 'cancelled' : reply.status;
  void chat.host.lifecycle.cancel({ runId, reason: 'Do It For Me settled the reply.' })
    .then(() => chat.finishRun({ runId, status, code: null, signal: null, resumable: false })).catch(logChatWriteError(ports));
}

async function showRequestedCredential({ requests, reply, turn, signal, report }: {
  requests?: CredentialRequests; reply: Reply; turn: ChatAgUiTurn; signal: AbortSignal; report?: ChatFailureReporter;
}) {
  const input = reply.credentialRequest;
  if (!requests || input === undefined) return;
  await appendCredentialCards({ requests, reply, turn, signal, report, destinations: async () => [await requests.resolveInput(JSON.parse(input))] });
}

/** How the turn ended. `acted` says something already ran, so this request must not simply be sent again. */
function settledOutcome({ status, events }: Reply, acted: boolean): AttemptOutcome {
  const notice = events.find((entry) => entry.kind === 'status');
  return { status, ...(notice ? { message: notice.label } : {}), ...(acted && { acted }) };
}

async function streamChat({ chat, input, turn, ports, signal, agentPlugins, resumeSessionId }: ChatAttempt, link: RunLink, commandStarted: () => boolean) {
  const { runId, agentId } = link;
  let sessionId: string | undefined;
  let activity = false;
  let toolRan = false;
  let resolve!: (outcome: AttemptOutcome) => void;
  let reject!: (error: unknown) => void;
  const outcome = new Promise<AttemptOutcome>((done, fail) => { resolve = done; reject = fail; });
  void outcome.catch(logChatWriteError(ports, 'chat.stream'));
  const requests = turn.owner === 'app' ? ports.credentialRequests : undefined;
  await streamChatRun({ lifecycle: chat.host.lifecycle, runId, agentId, stopSignal: signal, cooperative: true,
    allowCredentialDirective: Boolean(requests && !usesScopedChatMcp({ id: agentId, model: input.model })),
    push: (event) => turn.project(event), bufferedText: () => chat.bufferedText(runId),
    rawReplyText: () => chat.rawReplyText?.(runId) ?? '', awaitingInput: () => turn.awaitingInput,
    idleWarning: (waiting) => turn.emit({ type: EventType.CUSTOM, name: chatIdleEventName, value: waiting }),
    observe: (event) => {
      sessionId = sessionFromEvent({ event }) ?? sessionId;
      if (event.kind === 'agent' && ['tool_use', 'tool_result', 'a2ui', 'mcp-ui', 'text_delta'].includes(event.payload.type)) activity = true;
      toolRan ||= event.kind === 'agent' && event.payload.type.startsWith('tool_');
      reportEngineFailure(event, ports.report);
      deliverAgentEvent({ event, turn });
    },
    finish: async (reply, forced) => {
      try {
        if (canRetryResume({ resumeSessionId, sessionId, reply, forced, signal, activity: activity || commandStarted() })) {
          await ports.runs?.abandon(link);
          resolve({ retry: true });
          return;
        }
        await showRequestedCredential({ requests, reply, turn, signal, report: ports.report });
        await saveReply({ ...ports, link, sessionId: forced ? undefined : sessionId,
          reply: { ...reply, events: [...agentPlugins?.usageEvents() ?? [], ...reply.events] } });
        resolve(settledOutcome(reply, toolRan || commandStarted()));
      } catch (error) { reject(error); }
      finally {
        if (forced) settleForcedRun({ chat, runId, reply, ports });
      }
    },
  });
  return outcome;
}

function logChatWriteError(ports: ChatPorts, operation = 'chat.persist') {
  return (error: unknown) => { ports.report?.({ operation, error }); };
}

function assertChatEngine(chat: DesktopChat, { agentId, model }: AgentSelection) {
  // Fast availability itself depends on a saved key. Explain that before checking installation.
  if (agentId === fastApiId && !chat.supportsFastModel?.(model)) {
    throw new Error('Open API keys and save a key for this provider, then send your message again.');
  }
  if (!chat.isAgentInstalled({ id: agentId })) throw new Error(engineGoneNotice);
}

/** App chats get automatic Agent Plugin guidance; the turn's plugin run is forgotten when the reply settles. */
function pluginTurn({ chat, turn, ask, signal }: { chat: DesktopChat; turn: ChatAgUiTurn; ask?: AskChatApproval; signal: AbortSignal }) {
  const agentPlugins = turn.owner === 'app' && chat.autoPlugins ? chatAgentPluginTurn({ turn, ask, signal }) : undefined;
  return { agentPlugins, forgetPlugins: () => { if (agentPlugins) chat.autoPlugins?.forget({ turnId: agentPlugins.turnId }); } };
}

async function runChatAttempt(attempt: ChatAttempt, receivedAt?: number): Promise<AttemptOutcome> {
  const { chat, input, ports, turn, signal } = attempt;
  let commandStarted = false;
  const link = await chat.measureStartup(input.agentId, () => launchChatTurn(attempt, (id) => {
    commandStarted = true;
    turn.step(id);
  }), receivedAt);
  if (link.status) return link;
  const { runId } = link;
  turn.daemonRunId = runId;
  const cancel = () => chat.host.lifecycle.cancel({ runId, reason: 'Stopped by the user.' });
  const abort = () => { void cancel().catch(logChatWriteError(ports)); };
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  try {
    return await streamChat(attempt, link, () => commandStarted);
  } catch (error) {
    void cancel().catch(logChatWriteError(ports));
    await saveReply({ ...ports, link, reply: interruptedReply('Could not complete the assistant reply. You can retry your message.') }).catch(logChatWriteError(ports));
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

async function resumeFor({ input, chat, ports, prepared }: Omit<ChatAttempt, 'turn' | 'signal'>) {
  if (!chat.canResumeSession?.(input.agentId, input.model) || !ports.runs) return {};
  const key = sessionKey(input, chat.workDir);
  const latest = prepared.history.at(-1);
  const resumeSessionId = await ports.runs.resume({ conversationId: prepared.conversationId, agentId: input.agentId,
    sessionKey: key, previousReply: latest?.role === 'assistant' ? latest.id : undefined });
  return { key, resumeSessionId };
}

function announceSettled({ ports, conversationId, signal }: { ports: ChatPorts; conversationId?: string; signal: AbortSignal }) {
  if (!conversationId || signal.aborted) return;
  try { ports.turnSettled?.({ conversationId }); } catch (error) { ports.report?.({ operation: 'goals.turnSettled', error }); }
}

async function executeChat({ ports, input, turn, signal, ask, choose }: { ports: ChatPorts; input: ChatStart; turn: ChatAgUiTurn; signal: AbortSignal; ask?: AskChatApproval; choose?: AskChatChoice }) {
  const receivedAt = performance.now();
  const handled = await executeCredentialTurn({ ports, input, turn, signal });
  if (handled) return handled;
  // Each executor validates its own model against the actual launch context.
  const chat = await ports.ready;
  assertChatEngine(chat, input);
  await ports.runs?.drain();
  signal.throwIfAborted();
  if (turn.owner === 'external') await ports.conversations.ensure({ id: input.conversationId });
  const { agentPlugins, forgetPlugins } = pluginTurn({ chat, turn, ask, signal });
  let prepared: PreparedTurn | undefined;
  try {
    prepared = await prepareConversationTurn({ input, ...ports, byPerson: typedByPerson(input, turn.owner) });
    const attempt = { chat, input, ports, turn, signal, agentPlugins, ask, choose, prepared };
    const binding = await resumeFor(attempt);
    const outcome = await runChatAttempt({ ...attempt, ...binding }, receivedAt);
    if (!('retry' in outcome)) return outcome;
    signal.throwIfAborted();
    const fresh = await runChatAttempt({ ...attempt, key: binding.key });
    if ('retry' in fresh) throw new Error('The assistant could not start a new session.');
    return fresh;
  } finally {
    forgetPlugins();
    await prepared?.prepared?.dispose().catch(logChatWriteError(ports));
    announceSettled({ ports, conversationId: prepared?.conversationId ?? input.conversationId, signal });
  }
}

async function executeCredentialTurn({ ports, input, turn, signal }: {
  ports: ChatPorts; input: ChatStart; turn: ChatAgUiTurn; signal: AbortSignal;
}): Promise<Parameters<ChatAgUiTurn['finish']>[0] | undefined> {
  const requests = ports.credentialRequests;
  if (!requests || turn.owner !== 'app') return;
  const destinations = await requests.resolve({ prompt: input.prompt, secretRedacted: input.secretRedaction?.secretRedacted });
  if (!destinations.length) return;
  await ports.runs?.drain();
  signal.throwIfAborted();
  const { conversationId, agentId } = input;
  const { prepared } = await prepareConversationTurn({ input, ...ports, byPerson: false });
  const reply: Reply = { content: input.secretRedaction
    ? 'I removed a credential from your message. Enter the value in the secure card to save it.' : '', events: [], status: 'succeeded' };
  if (reply.content) turn.project({ kind: 'text', text: reply.content });
  try { await appendCredentialCards({ requests, reply, turn, signal, report: ports.report, destinations: async () => destinations }); }
  finally { await prepared?.dispose().catch(logChatWriteError(ports)); }
  await saveReply({ conversations: ports.conversations, link: { runId: turn.runId, conversationId, messageId: turn.messageId!, agentId }, reply });
  return { status: reply.status };
}

async function appendCredentialCards({ requests, reply, turn, signal, destinations, report }: {
  requests: CredentialRequests; reply: Reply; turn: ChatAgUiTurn; signal: AbortSignal;
  destinations: () => ReturnType<CredentialRequests['resolve']>; report?: ChatFailureReporter;
}) {
  const say = (message: string) => {
    const text = reply.content ? '\n\n' + message : message;
    reply.content += text;
    turn.project({ kind: 'text', text });
  };
  try {
    for (const destination of await destinations()) {
      if (signal.aborted) break;
      const result = await requests.open(destination, {
        context: { executionId: randomUUID(), principal: { id: credentialPrincipalId, roles: ['owner'] },
          run: { id: turn.runId }, input: {}, signal },
        options: { emitSurface: async ({ payload }) => {
          const event = projectCredentialCard(payload['resource']);
          if (event) { reply.events.push(event); turn.project(event); }
        } },
      });
      if (result.status === 'closed' || result.status === 'failed' || result.status === 'expired') break;
    }
  } catch (error) {
    report?.({ operation: 'chat.credentialCard', error });
    reply.status = 'failed';
    say('Could not open the credential card. Check the credential target and try again.');
  }
  if (signal.aborted) reply.status = 'canceled';
}

export class ChatAgUi extends ChatSession<SlideDeck, DeckExportFormat> {
  constructor({ ports, approvals, cards }: { ports: ChatPorts; approvals: ChatAgUiApprovals; cards?: ChatApprovalCards }) {
    super({ approvals, cards, ports: {
      history: ports.conversations, selection: ports.selection, runs: ports.runs, report: ports.report,
      execute: (request) => executeChat({ ...request, ports }),
    } });
  }
}
