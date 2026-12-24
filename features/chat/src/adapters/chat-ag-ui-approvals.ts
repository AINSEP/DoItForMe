import { randomUUID } from 'node:crypto';
import { EventType, type RunAgentInput } from '@ag-ui/core';
import { confirmationInterrupt, createAgUiResumeRegistry } from '@jini-ai/chat/server/ag-ui/resume';
import { approvalEventName, approvalLifetimeMs, type ChatApproval } from '@difm/contracts';
import { approvalWaiting } from './approval-waiting.ts';
import type { ChatAgUiTurn as Turn } from './chat-ag-ui-turn.ts';
type ChatAgUiTurn = Pick<Turn, 'emit' | 'follow' | 'closeMessage' | 'beginSegment' | 'segmentId' | 'owner' | 'threadId' | 'runId' | 'terminal' | 'lifetime'>;

type Request = ChatApproval & { turn: ChatAgUiTurn };
type Pause = { turn: ChatAgUiTurn; finish: (allow: boolean) => void; expire?: () => void; refused?: ChatApproval['refused'] };
type ResumeRegistry = ReturnType<typeof createAgUiResumeRegistry<Pause>>;

function approvalRegistry() {
  return createAgUiResumeRegistry<Pause>({
    // One waiting decision per chat; the session allows four chats at once.
    caps: { global: 4, perScope: 1 }, nowMs: Date.now,
    schedule: ({ delayMs, callback }) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
    onAbandon: ({ entry, reason }) => {
      if (reason === 'expired' && entry.state.expire) return entry.state.expire();
      if (!entry.state.turn.terminal) entry.state.turn.beginSegment({ runId: randomUUID() });
      entry.state.finish(false);
    },
  });
}

export function createChatAgUiApprovals() {
  const registry = approvalRegistry();
  function request(action: Request): Promise<boolean> {
    const { turn, title, message, detail } = action;
    const signal = AbortSignal.any([action.signal, turn.lifetime]);
    if (signal.aborted || turn.terminal) return Promise.resolve(false);
    return new Promise<boolean>((resolve, reject) => {
      const interruptId = randomUUID();
      const expiresAtMs = Date.now() + approvalLifetimeMs;
      const retryId = randomUUID();
      const retryUntilMs = expiresAtMs + 300_000;
      let parked = interruptId;
      const abort = () => registry.abandon({ interruptId: parked, reason: 'stopped' });
      const finish = (allow: boolean) => {
        signal.removeEventListener('abort', abort);
        resolve(allow && !signal.aborted);
      };
      const { owner: ownerKey, threadId, segmentId: parentRunId } = turn;
      const address = { ownerKey, scopeKey: JSON.stringify([ownerKey, threadId]), threadId, parentRunId };
      // Only the separate retry token survives expiry. Redeeming it parks a new
      // confirmation for the held invocation and cannot grant the old one.
      const expire = () => {
        action.refused?.('expired');
        parked = retryId;
        const retry = (again: boolean) => {
          signal.removeEventListener('abort', abort);
          resolve(again ? request(action) : false);
        };
        if (!registry.park({ ...address, interruptId: retryId, expiresAtMs: retryUntilMs, state: { turn, finish: retry, refused: action.refused } })) {
          if (!turn.terminal) turn.beginSegment({ runId: randomUUID() });
          finish(false);
        }
      };
      if (!registry.park({ ...address, interruptId, expiresAtMs, state: { turn, finish, expire, refused: action.refused } })) {
        reject(approvalWaiting());
        return;
      }
      signal.addEventListener('abort', abort, { once: true });
      turn.closeMessage();
      turn.emit({ type: EventType.STATE_DELTA, delta: [{ op: 'replace', path: '/status', value: 'awaiting-approval' }] });
      turn.emit({ type: EventType.CUSTOM, name: approvalEventName, value: { exchangeId: interruptId, title, message, detail, expiresAtMs, retryId, retryUntilMs } });
      turn.emit(confirmationInterrupt({ threadId, runId: parentRunId, interrupt: {
        id: interruptId, reason: 'confirmation', message, metadata: { exchangeId: interruptId },
      } }));
    });
  }

  return { request, resume: (input: ApprovalResume) => resumeApproval({ ...input, registry }) };
}

type ApprovalResume = { input: RunAgentInput; owner: string };

function resumeApproval({ input, owner, registry }: ApprovalResume & { registry: ResumeRegistry }) {
  const claimed = registry.claim({ input, ownerKey: owner });
  if (!claimed) throw new Error('This approval is no longer available.');
  const { turn, finish, refused } = claimed.entry.state;
  if (turn.terminal) {
    finish(false);
    throw new Error('This run has already ended.');
  }
  turn.beginSegment({ runId: claimed.runId });
  // A cancelled resume is not an answer, so only an explicit deny is reported.
  if (claimed.decision === 'deny') refused?.('declined');
  finish(claimed.decision === 'allow');
  return turn;
}

export type ChatAgUiApprovals = ReturnType<typeof createChatAgUiApprovals>;
