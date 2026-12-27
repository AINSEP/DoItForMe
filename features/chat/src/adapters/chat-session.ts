import type { ChatDelivery, ChatContinuation } from '@difm/contracts';
import { randomUUID, createHash } from 'node:crypto';
import { z } from 'zod';
import type { AGUIEvent, RunAgentInput } from '@ag-ui/core';
import { RunAgentInputSchema } from '@ag-ui/core/schemas';
import { resolveAgUiRunInput } from '@jini-ai/chat/server/ag-ui/run-input';
import { type ChatMessage } from '@jini-ai/chat';
import { redactHistory } from './history-redaction.js';
import {
  assistantContext, liveDocumentCall, pageContextSnapshot, workspaceContext, redactChatCredentials, redactSecrets,
  MAX_CHAT_PROMPT_LENGTH, chatFileReference, maxChatFiles,
  type AgentSelection, type PageContextSnapshot, type ChatFailureReporter,
} from '@difm/contracts';
import { readAgentSelection } from './desktop-agent-selection.js';
import type { ChatDatabasePorts } from './chat-database.js';
import type { ChatRunStore } from './chat-runs.js';
import { ChatAgUiTurn } from './chat-ag-ui-turn.js';
import type { ApprovalRelayRequest, AskChatApproval, ApprovalProposal, AskChatChoice, ChatChoice } from '@difm/contracts';
import type { ChatAgUiApprovals } from './chat-ag-ui-approvals.js';
import { createChatApprovalCards, type ChatApprovalCards } from './chat-approval-cards.js';

export type ChatStart = AgentSelection & { requestId: string; conversationId: string; messageId: string; prompt: string;
  secretRedaction?: ChatMessage['secretRedaction']; attachmentRefs?: string[]; folders?: string[]; assistantContext?: z.infer<typeof assistantContext>;
  /** Set only when the person wrote this message in the app's composer. Missing means they did not. */
  typed?: boolean; ownCommand?: boolean; activeOfficeId?: string; activeViewId?: string; workspace?: z.infer<typeof workspaceContext>; pageContext?: PageContextSnapshot };


const chatFolders = z.array(z.string().min(1).max(1_000)).max(20);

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

function readStart({ input, selection }: { input: RunAgentInput; selection: { read: () => AgentSelection | null } }): ChatStart {
  const run = resolveAgUiRunInput({ body: input, maxHistoryMessages: 1, ids: { newId: randomUUID } });
  const user = input.messages.at(-1);
  if (!run || user?.role !== 'user') throw new Error('Send a user message.');
  const props = (input.forwardedProps ?? {}) as Record<string, unknown>;
  const selected = run.agentId === undefined ? selection.read() : readAgentSelection({ input: props });
  if (!selected) throw new Error('Choose a supported agent and model.');
  const activeViewId = z.uuid().optional().parse(props.activeViewId);
  const redacted = redactChatCredentials({ text: readPrompt({ value: user.content }) });
  const reported = z.object({ secretRedacted: z.literal(true), count: z.int().positive() }).safeParse(props.secretRedaction);
  return {
    typed: z.boolean().optional().catch(undefined).parse(props.typed),
    ownCommand: z.boolean().optional().catch(undefined).parse(props.ownCommand),
    activeOfficeId: z.uuid().optional().parse(props.activeOfficeId),
    assistantContext: assistantContext.safeParse(props.assistantContext).data,
    workspace: workspaceContext.safeParse(props.workspace).data,
    pageContext: pageContextSnapshot.safeParse(props.pageContext).data,
    ...(activeViewId === undefined ? {} : { activeViewId }),
    requestId: readId({ value: input.runId }), conversationId: readId({ value: input.threadId }),
    messageId: readId({ value: user.id }), prompt: redactSecrets({ input: redacted.text }),
    secretRedaction: redacted.secretRedacted ? { secretRedacted: true, count: redacted.count } : reported.data,
    ...selected, attachmentRefs: validatedAttachmentRefs({ values: props.attachmentRefs }),
    folders: chatFolders.optional().parse(props.folders),
  };
}

type ActiveRun<Turn> = { turn: Turn; cancel: AbortController };
type Execute<Deck, Format extends string> = (input: {
  input: ChatStart; turn: ChatAgUiTurn<Deck, Format>; signal: AbortSignal; ask?: AskChatApproval; choose?: AskChatChoice;
}) => Promise<Parameters<ChatAgUiTurn['finish']>[0]>;
type SessionPorts<Deck, Format extends string> = {
  history: Pick<ChatDatabasePorts['conversations'], 'loadMessages'>;
  selection: { read: () => AgentSelection | null };
  runs?: Pick<ChatRunStore, 'protect' | 'unprotect' | 'recordApproval'>;
  execute: Execute<Deck, Format>;
  report?: ChatFailureReporter;
};
type Address = { runId: string; owner: string };

const maxActiveRuns = 4;
const maxRememberedChats = 32;
const chatKey = ({ owner, threadId }: { owner: string; threadId: string }) => JSON.stringify([owner, threadId]);

export class ChatSession<Deck, Format extends string> implements ChatDelivery, ChatContinuation {
  readonly #ports: SessionPorts<Deck, Format>;
  readonly #approvals: ChatAgUiApprovals;
  readonly #cards: ChatApprovalCards;
  readonly #stopped = new Set<string>();
  // Both are keyed by owner and conversation: one reply at a time in a chat, several chats at once.
  readonly #active = new Map<string, ActiveRun<ChatAgUiTurn<Deck, Format>>>();
  readonly #last = new Map<string, ChatAgUiTurn<Deck, Format>>();

  constructor({ ports, approvals, cards = createChatApprovalCards() }: { ports: SessionPorts<Deck, Format>; approvals: ChatAgUiApprovals; cards?: ChatApprovalCards }) {
    this.#ports = ports;
    this.#approvals = approvals;
    this.#cards = cards;
  }

  #find({ runId, owner }: Address) {
    return [...[...this.#active.values()].map((run) => run.turn), ...this.#last.values()]
      .find((turn) => turn.runId === runId && turn.owner === owner);
  }

  #assertSlot(key: string) {
    if (this.#active.has(key)) throw new Error('The assistant is still finishing the previous reply.');
    if (this.#active.size >= maxActiveRuns) throw new Error('Four chats are already replying. Wait for one to finish or stop one.');
  }

  // Only the newest reply of the most recently answered chats can be reattached.
  #settle(key: string, turn: ChatAgUiTurn<Deck, Format>) {
    this.#active.delete(key);
    this.#last.delete(key);
    this.#last.set(key, turn);
    if (this.#last.size > maxRememberedChats) this.#last.delete(this.#last.keys().next().value!);
  }

  #start({ input, owner }: { input: RunAgentInput; owner: string }) {
    const key = chatKey({ owner, threadId: input.threadId });
    this.#assertSlot(key);
    if (this.#stopped.delete(owner + ':' + input.runId)) throw new Error('Stopped by the user.');
    const ports = this.#ports;
    const launch = readStart({ input, selection: ports.selection });
    const turn = new ChatAgUiTurn<Deck, Format>({ runId: launch.requestId, threadId: launch.conversationId, owner });
    const scopedLaunch = owner === 'external'
      ? { ...launch, conversationId: 'ag-ui-' + createHash('sha256').update(launch.conversationId).digest('hex'), activeViewId: undefined, activeOfficeId: undefined, assistantContext: undefined, workspace: undefined, pageContext: undefined }
      : launch;
    turn.messageId = `reply-${launch.messageId}`;
    const cancel = new AbortController();
    this.#active.set(key, { turn, cancel });
    ports.runs?.protect?.({ requestId: launch.requestId, id: scopedLaunch.conversationId });
    turn.settled = ports.execute({ input: scopedLaunch, turn, signal: cancel.signal, ...(owner === 'app' && {
      ask: (proposal) => this.#ask({ turn, proposal }), choose: (proposal) => this.#choose(turn, proposal),
    }) }).catch((error: unknown) => {
      if (!cancel.signal.aborted) ports.report?.({ operation: 'chat.execute', error });
      return { status: cancel.signal.aborted ? 'canceled' as const : 'failed' as const,
        ...(error instanceof Error ? { message: redactSecrets({ input: error.message }) } : {}) };
    }).then((result) => {
      ports.runs?.unprotect?.({ requestId: launch.requestId });
      this.#settle(key, turn);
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

  #appTurns() {
    return [...this.#active.values()].map((run) => run.turn).filter((turn) => turn.owner === 'app');
  }

  liveDocument(raw: unknown) {
    const input = liveDocumentCall.parse(raw);
    if (!input.runId && this.#active.size > 1) throw new Error('More than one chat is replying. Reopen this chat and try again.');
    const turn = this.#appTurns().find(({ runId }) => !input.runId || runId === input.runId);
    return turn?.liveDocument.handle(input);
  }

  async stop({ runId, owner }: Address) {
    const turn = this.#find({ runId, owner });
    const active = turn && this.#active.get(chatKey(turn));
    if (active && active.turn === turn) {
      active.cancel.abort();
      return active.turn.settled;
    }
    if (!turn) {
      if (this.#stopped.size >= 32) this.#stopped.delete(this.#stopped.values().next().value!);
      this.#stopped.add(owner + ':' + runId);
    }
  }

  stopAppRuns() {
    const turns = this.#appTurns();
    if (turns.length) return Promise.all(turns.map((turn) => this.stop(turn)));
  }

  async resetSession() {
    const runs = [...this.#active.values()];
    for (const run of runs) run.cancel.abort();
    await Promise.all(runs.map((run) => run.turn.settled));
    this.#last.clear();
    this.#stopped.clear();
  }

  async load({ conversationId }: { conversationId: string }): Promise<ChatMessage[]> {
    const turn = this.#active.get(chatKey({ owner: 'app', threadId: conversationId }))?.turn;
    const messages = await redactHistory(await this.#ports.history.loadMessages({ conversationId }));
    if (turn?.messageId &&
      !messages.some(({ id }) => id === turn.messageId)) {
      messages.push({ id: turn.messageId, role: 'assistant', content: '', runId: turn.runId, runStatus: 'running' });
    }
    return messages;
  }

  #ask({ turn, proposal }: { turn: ChatAgUiTurn<Deck, Format>; proposal: ApprovalProposal }) {
    const active = this.#active.get(chatKey(turn));
    if (active?.turn !== turn || active.cancel.signal.aborted) return Promise.resolve(false);
    const signal = AbortSignal.any([proposal.signal, active.cancel.signal]);
    return this.#cards.ask({ turn, proposal: { ...proposal, signal }, record: (cardId, resource) => {
      this.#ports.runs?.recordApproval({ conversationId: turn.threadId, messageId: turn.messageId!, cardId, resource });
    } });
  }

  async #choose(turn: ChatAgUiTurn<Deck, Format>, proposal: ChatChoice) {
    const active = this.#active.get(chatKey(turn));
    if (active?.turn !== turn || active.cancel.signal.aborted) return;
    const signal = AbortSignal.any([proposal.signal, active.cancel.signal]);
    return this.#cards.choose({ turn, proposal: { ...proposal, signal }, record: (cardId, resource) => {
      this.#ports.runs?.recordApproval({ conversationId: turn.threadId, messageId: turn.messageId!, cardId, resource });
    } });
  }

  pendingApproval(conversationId?: string) { return this.#cards.pending(conversationId); }
  pendingApprovals() { return this.#cards.pendingSummaries().map(({ title: _title, ...notice }) => notice); }
  pendingApprovalForRun(runId: string) { return this.#cards.pendingForRun(runId); }
  pendingApprovalSummaries() { return this.#cards.pendingSummaries(); }
  answerApproval(input: Parameters<ChatApprovalCards['answer']>[0]) { return this.#cards.answer(input); }

  answerApprovalForRun(input: Parameters<ChatApprovalCards['answer']>[0], runId: string) {
    return this.#cards.answerForRun(input, runId);
  }

  // A caller that names its run gets that chat or none. Without a name, only a lone run is unambiguous.
  approveActive(proposal: ApprovalProposal, runId?: string) {
    const turns = this.#appTurns();
    const turn = runId !== undefined ? turns.find((run) => run.daemonRunId === runId || run.runId === runId)
      : this.#active.size === 1 ? turns[0] : undefined;
    if (turn) return this.#ask({ turn, proposal });
  }

  approve({ daemonRunId, proposal, ...request }: ApprovalRelayRequest) {
    const turn = daemonRunId ? [...this.#active.values()].find((run) => run.turn.daemonRunId === daemonRunId)?.turn : undefined;
    if (!turn) return;
    if (turn.owner === 'app') return proposal ? this.#ask({ turn, proposal }) : Promise.resolve(false);
    return this.#approvals.request({ ...request, turn });
  }
}
