import type { LearningTrigger } from '@difm/contracts/learning';
import { classifyMemory, planApplies } from '../core/policy.js';
import { isCredentialError, memoryWriteMessage, recordEvent, type Draft, type LearningContext, type LearningMemory } from './context.js';

export type ProposalResult = { status: 'applied' | 'pending' | 'duplicate' | 'blocked'; id?: string; learningId?: string; reason?: string };

function accepted(memory: LearningMemory, id: string) {
  try { memory.decide({ id, accept: true }); return true; } catch (error) { if (error instanceof Error) return false; throw error; }
}

function blocked(ctx: LearningContext, { error, runId, trigger }: { error: unknown; runId: string; trigger: LearningTrigger }): ProposalResult {
  // A blocked row keeps only the reason, never the text that was refused.
  const credential = isCredentialError(error);
  const event = recordEvent(ctx, { action: 'blocked', targetKey: '', status: 'rejected', trigger, risk: 'risky', riskReasons: [credential ? 'credentials' : 'write-policy'], sourceRunId: runId });
  ctx.changed();
  return { status: 'blocked', learningId: event.id, reason: memoryWriteMessage(error, 'Not allowed by the memory write policy.') };
}

const mayApply = (store: LearningContext['store'], held?: boolean) => !held && store.settings().autoApply;

export function applyProposal(ctx: LearningContext, { draft, runId, trigger = 'ai', alreadyApplied, held }: {
  draft: Draft; runId: string; trigger?: LearningTrigger; alreadyApplied?: number;
  /** The draft did not come only from words the person typed, so it waits in Needs review. */
  held?: boolean;
}): ProposalResult {
  const { store, memory } = ctx;
  const verdict = classifyMemory(draft);
  const [plan] = planApplies({ items: [verdict], autoApply: mayApply(store, held), alreadyApplied: alreadyApplied ?? store.appliedInRun(runId) });
  let proposed: ReturnType<LearningMemory['propose']>;
  try { proposed = memory.propose({ runId, draft }); } catch (error) { return blocked(ctx, { error, runId, trigger }); }
  if (proposed.status === 'duplicate') return { status: 'duplicate' };
  const status = plan === 'apply' && accepted(memory, proposed.id) ? 'applied' as const : 'pending' as const;
  const event = recordEvent(ctx, { action: 'added', targetKey: proposed.id, afterText: store.memory(proposed.id)?.text ?? null, trigger, risk: verdict.risk, riskReasons: verdict.reasons, sourceRunId: runId, status });
  ctx.changed();
  return { status, id: proposed.id, learningId: event.id };
}

/** Memory candidates from before the ledger existed show up in Needs review once. */
export function backfill(ctx: LearningContext) {
  for (const entry of ctx.store.unledgeredCandidates()) {
    const verdict = classifyMemory(entry);
    recordEvent(ctx, { action: 'added', targetKey: entry.id, status: 'pending', trigger: entry.source === 'assistant' ? 'ai' : 'manual', risk: verdict.risk,
      riskReasons: verdict.reasons, afterText: entry.text, sourceRunId: entry.sourceRunId });
  }
}
