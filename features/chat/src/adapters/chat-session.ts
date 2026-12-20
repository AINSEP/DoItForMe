import type { ChatDelivery, ChatContinuation } from '@difm/contracts';
import { randomUUID, createHash } from 'node:crypto';
import { z } from 'zod';
import type { AGUIEvent, RunAgentInput } from '@ag-ui/core';
import { RunAgentInputSchema } from '@ag-ui/core/schemas';
import { resolveAgUiRunInput } from '@jini-ai/chat/server/ag-ui/run-input';
import { redactUserHistory, type ChatMessage } from '@jini-ai/chat';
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
  secretRedaction?: ChatMessage['secretRedaction']; attachmentRefs?: string[]; assistantContext?: z.infer<typeof assistantContext>;
  activeOfficeId?: string; activeViewId?: string; workspace?: z.infer<typeof workspaceContext>; pageContext?: PageContextSnapshot };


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
    activeOfficeId: z.uuid().optional().parse(props.activeOfficeId),
    assistantContext: assistantContext.safeParse(props.assistantContext).data,
    workspace: workspaceContext.safeParse(props.workspace).data,
    pageContext: pageContextSnapshot.safeParse(props.pageContext).data,
    ...(activeViewId === undefined ? {} : { activeViewId }),
    requestId: readId({ value: input.runId }), conversationId: readId({ value: input.threadId }),
    messageId: readId({ value: user.id }), prompt: redactSecrets({ input: redacted.text }),
    secretRedaction: redacted.secretRedacted ? { secretRedacted: true, count: redacted.count } : reported.data,
    ...selected, attachmentRefs: validatedAttachmentRefs({ values: props.attachmentRefs }),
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
type ConversationAddress = Address & { threadId: string };
const maxCompletedRuns = 32;

function replayKey({ owner, threadId, runId }: ConversationAddress) {
  return JSON.stringify([owner, threadId, runId]);
}

export class ChatSession<Deck, Format extends string> implements ChatDelivery, ChatContinuation {
  readonly #ports: SessionPorts<Deck, Format>;
  readonly #approvals: ChatAgUiApprovals;
  readonly #cards: ChatApprovalCards;
  readonly #stopped = new Set<string>();
  readonly #active = new Map<string, ActiveRun<ChatAgUiTurn<Deck, Format>>>();
  readonly #completed = new Map<string, ChatAgUiTurn<Deck, Format>>();

  constructor({ ports, approvals, cards = createChatApprovalCards() }: { ports: SessionPorts<Deck, Format>; approvals: ChatAgUiApprovals; cards?: ChatApprovalCards }) {
    this.#ports = ports;
    this.#approvals = approvals;
    this.#cards = cards;
  }

  #turns() {
    return [...this.#active.values()].map(({ turn }) => turn);
  }

  #running(turn?: ChatAgUiTurn<Deck, Format>) {
    for (const active of this.#active.values()) if (active.turn === turn) return active;
  }

  #findActive({ runId, owner }: Address) {
    return this.#turns().find((turn) => turn.runId === runId && turn.owner === owner);
  }

  #findForConversation(address: ConversationAddress, active = this.#findActive(address)) {
    if (active?.threadId === address.threadId) return active;
    return this.#completed.get(replayKey(address));
  }

  #remember(turn: ChatAgUiTurn<Deck, Format>) {
    if (this.#completed.size >= maxCompletedRuns) this.#completed.delete(this.#completed.keys().next().value!);
    this.#completed.set(replayKey(turn), turn);
  }

  #start({ input, owner }: { input: RunAgentInput; owner: string }) {
    if (this.#active.has(input.threadId)) {
      throw Object.assign(new Error('The assistant is still finishing the previous reply. Wait for it to finish before sending another message.'), {
        code: 'CHAT_RUN_BUSY',
      });
    }
    if (this.#stopped.delete(owner + ':' + input.runId)) throw new Error('Stopped by the user.');
    const ports = this.#ports;
    const launch = readStart({ input, selection: ports.selection });
    const turn = new ChatAgUiTurn<Deck, Format>({ runId: launch.requestId, threadId: launch.conversationId, owner });
    const scopedLaunch = owner === 'external'
      ? { ...launch, conversationId: 'ag-ui-' + createHash('sha256').update(launch.conversationId).digest('hex'), activeViewId: undefined, activeOfficeId: undefined, assistantContext: undefined, workspace: undefined, pageContext: undefined }
      : launch;
    turn.messageId = `reply-${launch.messageId}`;
    const cancel = new AbortController();
    this.#active.set(launch.conversationId, { turn, cancel });
    ports.runs?.protect?.({ requestId: launch.requestId, id: scopedLaunch.conversationId });
    turn.settled = ports.execute({ input: scopedLaunch, turn, signal: cancel.signal, ...(owner === 'app' && {
      ask: (proposal) => this.#ask({ turn, proposal }), choose: (proposal) => this.#choose(turn, proposal),
    }) }).catch((error: unknown) => {
      if (!cancel.signal.aborted) ports.report?.({ operation: 'chat.execute', error });
      return { status: cancel.signal.aborted ? 'canceled' as const : 'failed' as const,
        ...(error instanceof Error ? { message: redactSecrets({ input: error.message }) } : {}) };
    }).then((result) => {
      ports.runs?.unprotect?.({ requestId: launch.requestId });
      this.#remember(turn);
      this.#active.delete(launch.conversationId);
      turn.finish(result);
    });
    return turn;
  }

  open({ raw, owner, sink }: { raw: unknown; owner: string; sink: (event: AGUIEvent) => void }) {
    const parsed = RunAgentInputSchema.parse(raw) as RunAgentInput;
    if (parsed.resume?.length) return this.#approvals.resume({ input: parsed, owner }).follow({ sink, replay: false });
    if (parsed.parentRunId) {
      const found = this.#findForConversation({ runId: parsed.parentRunId, owner, threadId: parsed.threadId });
      if (!found) throw new Error('This reply is no longer available.');
      return found.follow({ sink, replay: true });
    }
    const address = { runId: parsed.runId, owner, threadId: parsed.threadId };
    const active = this.#findActive(address);
    const found = this.#findForConversation(address, active);
    if (found) return found.follow({ sink, replay: true });
    if (active) throw new Error('The run belongs to another conversation.');
    return this.#start({ input: parsed, owner }).follow({ sink, replay: true });
  }

  liveDocument(raw: unknown) {
    const input = liveDocumentCall.parse(raw);
    for (const { turn } of this.#active.values()) {
      if (turn.owner !== 'app') continue;
      const operation = turn.liveDocument.handle(input);
      if (operation) return operation;
    }
  }

  async stop({ runId, owner }: Address) {
    const turn = this.#findActive({ runId, owner });
    const active = this.#running(turn);
    if (active) {
      active.cancel.abort();
      return active.turn.settled;
    }
    for (const completed of this.#completed.values()) {
      if (completed.runId === runId && completed.owner === owner) return;
    }
    if (this.#stopped.size >= 32) this.#stopped.delete(this.#stopped.values().next().value!);
    this.#stopped.add(owner + ':' + runId);
  }

  async load({ conversationId }: { conversationId: string }): Promise<ChatMessage[]> {
    const turn = this.#active.get(conversationId)?.turn;
    const messages = redactUserHistory({ history: await this.#ports.history.loadMessages({ conversationId }) }, { redactUserText: redactChatCredentials });
    if (turn?.owner === 'app' && turn.threadId === conversationId && turn.messageId &&
      !messages.some(({ id }) => id === turn.messageId)) {
      messages.push({ id: turn.messageId, role: 'assistant', content: '', runId: turn.runId, runStatus: 'running' });
    }
    return messages;
  }

  #ask({ turn, proposal }: { turn: ChatAgUiTurn<Deck, Format>; proposal: ApprovalProposal }) {
    const active = this.#running(turn);
    if (!active || active.cancel.signal.aborted) return Promise.resolve(false);
    const signal = AbortSignal.any([proposal.signal, active.cancel.signal]);
    return this.#cards.ask({ turn, proposal: { ...proposal, signal }, record: (cardId, resource) => {
      this.#ports.runs?.recordApproval({ conversationId: turn.threadId, messageId: turn.messageId!, cardId, resource });
    } });
  }

  async #choose(turn: ChatAgUiTurn<Deck, Format>, proposal: ChatChoice) {
    const active = this.#running(turn);
    if (!active || active.cancel.signal.aborted) return;
    const signal = AbortSignal.any([proposal.signal, active.cancel.signal]);
    return this.#cards.choose({ turn, proposal: { ...proposal, signal }, record: (cardId, resource) => {
      this.#ports.runs?.recordApproval({ conversationId: turn.threadId, messageId: turn.messageId!, cardId, resource });
    } });
  }

  pendingApproval(conversationId?: string) { return this.#cards.pending(conversationId); }
  pendingApprovalSummary() { return this.#cards.pendingSummary(); }
  answerApproval(input: Parameters<ChatApprovalCards['answer']>[0]) { return this.#cards.answer(input); }

  approve({ daemonRunId, proposal, ...request }: ApprovalRelayRequest) {
    if (!daemonRunId) return;
    const turn = this.#turns().find((candidate) => candidate.daemonRunId === daemonRunId);
    if (!turn) return;
    if (turn.owner === 'app') return proposal ? this.#ask({ turn, proposal }) : Promise.resolve(false);
    return this.#approvals.request({ ...request, turn });
  }
}
