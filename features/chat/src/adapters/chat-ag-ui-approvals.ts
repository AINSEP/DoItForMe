import { randomUUID } from 'node:crypto';
import { EventType, type RunAgentInput } from '@ag-ui/core';
import { confirmationInterrupt, createAgUiResumeRegistry } from '@jini-ai/chat/server/ag-ui/resume';
import { approvalEventName } from '@difm/contracts';
import type { ChatAgUiTurn as Turn } from './chat-ag-ui-turn.ts';
type ChatAgUiTurn = Pick<Turn, 'emit' | 'follow' | 'closeMessage' | 'beginSegment' | 'segmentId' | 'owner' | 'threadId' | 'runId' | 'terminal' | 'lifetime'>;

export type ChatApproval = { title: string; message: string; detail: string; signal: AbortSignal };
type Pause = { turn: ChatAgUiTurn; finish: (allow: boolean) => void };
type ResumeRegistry = ReturnType<typeof createAgUiResumeRegistry<Pause>>;

export function createChatAgUiApprovals() {
  const registry = createAgUiResumeRegistry<Pause>({
    caps: { global: 1, perScope: 1 }, nowMs: Date.now,
    schedule: ({ delayMs, callback }) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
    onAbandon: ({ entry }) => {
      if (!entry.state.turn.terminal) entry.state.turn.beginSegment({ runId: randomUUID() });
      entry.state.finish(false);
    },
  });

  function request({ turn, title, message, detail, signal }: ChatApproval & { turn: ChatAgUiTurn }) {
    if (signal.aborted || turn.terminal) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const interruptId = randomUUID();
      const expiresAtMs = Date.now() + 120_000;
      const abort = () => registry.abandon({ interruptId, reason: 'stopped' });
      const finish = (allow: boolean) => {
        signal.removeEventListener('abort', abort);
        resolve(allow && !signal.aborted);
      };
      const { owner: ownerKey, threadId, segmentId: parentRunId } = turn;
      if (!registry.park({ ownerKey, scopeKey: ownerKey, threadId, parentRunId, interruptId, expiresAtMs, state: { turn, finish } })) {
        finish(false);
        return;
      }
      signal.addEventListener('abort', abort, { once: true });
      turn.closeMessage();
      turn.emit({ type: EventType.STATE_DELTA, delta: [{ op: 'replace', path: '/status', value: 'awaiting-approval' }] });
      turn.emit({ type: EventType.CUSTOM, name: approvalEventName, value: { exchangeId: interruptId, title, message, detail, expiresAtMs } });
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
  const { turn, finish } = claimed.entry.state;
  if (turn.terminal) {
    finish(false);
    throw new Error('This run has already ended.');
  }
  turn.beginSegment({ runId: claimed.runId });
  finish(claimed.decision === 'allow');
  return turn;
}

export type ChatAgUiApprovals = ReturnType<typeof createChatAgUiApprovals>;
