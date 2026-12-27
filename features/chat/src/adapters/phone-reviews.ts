import { randomUUID } from 'node:crypto';
import type { PhoneApprovalTarget as ApprovalTarget, PhoneDecision as Decision, PhoneReviewRequest } from '@difm/contracts';
export type { PhoneReviewRequest } from '@difm/contracts';
import { ToolInputError } from '@jini-ai/core';
import { redactData, redactSecrets } from '@difm/contracts';
import type { PhoneReview as PhoneReviewFields } from '@difm/contracts';
import type { PhoneRunStore } from './phone-run-store.ts';

export type PhoneReviewOutcome = { kind: 'approve' | 'reject' | 'expired' | 'cancelled' };
type Pending = { pairingId: string; runId: string; expiresAt: number; active: () => boolean; finish: (outcome: PhoneReviewOutcome) => void };
type ReviewInput = {
  runId: string; pairingId: string; request: PhoneReviewRequest; signal: AbortSignal;
  notify: (input: { text: string; approval: ApprovalTarget }) => void; active: () => boolean;
};
const reviewLifetime = 3 * 60_000;

export function phoneText(text: string) {
  return redactSecrets({ input: text });
}

function reviewArguments(args: unknown) {
  const raw = JSON.stringify(args, null, 2);
  const redacted = JSON.stringify(redactData(args), null, 2);
  if (raw !== redacted || raw.length > 2_500) {
    throw new ToolInputError({ message: 'Use short arguments without secrets so the owner can review the exact action.' });
  }
  return raw;
}

function reviewPrompt({ id, server, tool, args, destructive, about }: Pick<PhoneReviewFields, 'id' | 'server' | 'tool' | 'args'> & { destructive: boolean; about?: string }) {
  const heading = `Do It For Me needs approval for ${server} · ${tool}${destructive ? ' (destructive action)' : ''}.`;
  const text = [heading, ...(about ? [about] : []), args, `Review in Tasks → Needs you, reply approve or deny, or use /approve ${id} or /deny ${id}.`].join('\n\n');
  if (text.length > 3700) throw new ToolInputError({ message: 'This review is too long to display safely on the paired channel.' });
  return text;
}

export function bindPhoneReviews(store: PhoneRunStore) {
  const pending = new Map<string, Pending>();
  const isPending = ({ id, expiresAt }: ApprovalTarget) => {
    const entry = pending.get(id);
    return Boolean(entry?.expiresAt === expiresAt && expiresAt > Date.now() && entry.active());
  };
  const ask = ({ runId, pairingId, request, signal, notify, active }: ReviewInput) => {
    signal.throwIfAborted();
    if ([...pending.values()].some((entry) => entry.runId === runId)) throw new ToolInputError({ message: 'Wait for the current review before requesting another action.' });
    const id = randomUUID();
    const expiresAt = Date.now() + reviewLifetime;
    const server = phoneText(request.connectionLabel).slice(0, 180);
    const tool = phoneText(request.remoteName).slice(0, 180);
    const args = reviewArguments(request.arguments);
    const text = reviewPrompt({ id, server, tool: request.title ? phoneText(request.title) : tool, args,
      destructive: request.destructive, about: request.about && phoneText(request.about) });
    store.addReview({ id, runId, pairingId, expiresAt, server, tool, args });
    return new Promise<PhoneReviewOutcome>((resolve) => {
      const finish = (outcome: PhoneReviewOutcome) => {
        if (!pending.delete(id)) return;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        const state = outcome.kind === 'approve' ? 'approved' : outcome.kind === 'reject' ? 'denied' : outcome.kind;
        let persisted = false;
        try { store.setReview(state, id); persisted = true; }
        finally { resolve(persisted ? outcome : { kind: 'cancelled' }); }
      };
      const cancel = () => finish({ kind: 'cancelled' });
      const timer = setTimeout(() => finish({ kind: 'expired' }), reviewLifetime);
      timer.unref();
      pending.set(id, { pairingId, runId, expiresAt, active: () => !signal.aborted && active(), finish });
      signal.addEventListener('abort', cancel, { once: true });
      notify({ approval: { id, expiresAt }, text });
    });
  };
  const decide = ({ id, decision, pairingId, runId, expiresAt }: {
    id: string; decision: Decision; pairingId?: string; runId?: string; expiresAt?: number;
  }) => {
    const entry = pending.get(id);
    if (!entry || !isPending({ id, expiresAt: entry.expiresAt })) return false;
    if (pairingId !== undefined && pairingId !== entry.pairingId) return false;
    if (runId !== undefined && runId !== entry.runId) return false;
    if (expiresAt !== undefined && expiresAt !== entry.expiresAt) return false;
    entry.finish({ kind: decision });
    return true;
  };
  return { ask, isPending, decide };
}
