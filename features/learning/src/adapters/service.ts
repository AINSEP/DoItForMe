import type { LearningEvent, LearningFeedPage, LearningSettings, LearningTrigger } from '@difm/contracts/learning';
import { classifyMemory, planApplies, type MemoryKindName } from '../core/policy.js';
import type { LearningStore } from './store.js';

export class LearningError extends Error {}

type Draft = { text: string; kind: MemoryKindName; conversationId?: string };
/** The slice of the Memory service learning needs. Writes go through it so its write policy always applies. */
export interface LearningMemory {
  propose(input: { runId: string; draft: Draft }): { status: 'duplicate' } | { status: 'pending'; id: string };
  decide(input: { id: string; accept: boolean }): void;
  edit(input: Draft & { id: string }): void;
  delete(input: { id: string }): void;
}
export type ProposalResult = { status: 'applied' | 'pending' | 'duplicate' | 'blocked'; id?: string; learningId?: string; reason?: string };

export function createLearningService({ store, memory, now, newId, changed }: {
  store: LearningStore; memory: LearningMemory; now: () => number; newId: () => string; changed: () => void;
}) {
  const row = (id: string) => {
    const event = store.get(id);
    if (!event) throw new LearningError('That learning entry no longer exists.');
    return event;
  };
  const record = (input: Partial<LearningEvent> & Pick<LearningEvent, 'action' | 'targetKey' | 'status' | 'trigger'>) => {
    const id = newId();
    return store.insert({ id, groupId: id, kind: 'memory', beforeText: null, afterText: null, risk: 'safe', riskReasons: [], sourceRunId: null,
      sourceConversationId: null, sourceMessageId: null, createdAt: now(), decidedAt: input.status === 'pending' ? null : now(), undoOf: null, ...input });
  };
  const guarded = (work: () => void) => {
    try { work(); } catch (error) { throw new LearningError(error instanceof Error ? error.message : 'The memory write failed.'); }
  };

  const accepted = (id: string) => {
    try { memory.decide({ id, accept: true }); return true; } catch { return false; }
  };

  function blocked({ error, runId, trigger }: { error: unknown; runId: string; trigger: LearningTrigger }): ProposalResult {
    // A blocked row keeps only the reason, never the text that was refused.
    const event = record({ action: 'blocked', targetKey: '', status: 'rejected', trigger, risk: 'risky', riskReasons: ['write-policy'], sourceRunId: runId });
    changed();
    return { status: 'blocked', learningId: event.id, reason: error instanceof Error ? error.message : 'Not allowed by the memory write policy.' };
  }

  function applyProposal({ draft, runId, trigger = 'ai', alreadyApplied }: { draft: Draft; runId: string; trigger?: LearningTrigger; alreadyApplied?: number }): ProposalResult {
    const verdict = classifyMemory(draft);
    const [plan] = planApplies({ items: [verdict], autoApply: store.settings().autoApply, alreadyApplied: alreadyApplied ?? store.appliedInRun(runId) });
    let proposed: ReturnType<LearningMemory['propose']>;
    try { proposed = memory.propose({ runId, draft }); } catch (error) { return blocked({ error, runId, trigger }); }
    if (proposed.status === 'duplicate') return { status: 'duplicate' };
    const status = plan === 'apply' && accepted(proposed.id) ? 'applied' as const : 'pending' as const;
    const event = record({ action: 'added', targetKey: proposed.id, afterText: draft.text, trigger, risk: verdict.risk, riskReasons: verdict.reasons, sourceRunId: runId, status });
    changed();
    return { status, id: proposed.id, learningId: event.id };
  }

  function backfill() {
    for (const entry of store.unledgeredCandidates()) {
      const verdict = classifyMemory(entry);
      record({ action: 'added', targetKey: entry.id, status: 'pending', trigger: entry.source === 'assistant' ? 'ai' : 'manual', risk: verdict.risk, riskReasons: verdict.reasons,
        afterText: entry.text, sourceRunId: entry.sourceRunId, createdAt: now() });
    }
  }

  function feed(input: { status?: string; kind?: string; query?: string; messageId?: string; offset?: number }): LearningFeedPage {
    backfill();
    return { ...store.feed(input), pendingCount: store.pendingCount() };
  }

  function undo({ id }: { id: string }) {
    const event = row(id);
    if (event.status !== 'applied') throw new LearningError('Only something that was applied can be undone.');
    if (event.kind !== 'memory') throw new LearningError('Only memory changes can be undone here.');
    const current = store.memory(event.targetKey);
    if (event.action === 'added') {
      if (current && current.text !== event.afterText) throw new LearningError('It changed since it was learned. Edit it instead of undoing.');
      if (current) guarded(() => memory.delete({ id: current.id }));
    } else if (event.action === 'edited') {
      if (!current || current.text !== event.afterText || event.beforeText === null) throw new LearningError('It changed since. Edit it instead of undoing.');
      guarded(() => memory.edit({ id: current.id, text: event.beforeText ?? '', kind: current.kind, conversationId: current.conversationId }));
    } else throw new LearningError('This entry cannot be undone.');
    store.settle({ id, status: 'undone', decidedAt: now() });
    changed();
    return row(id);
  }

  function decide({ id, accept }: { id: string; accept: boolean }) {
    const event = row(id);
    if (event.status !== 'pending') throw new LearningError('This entry is not waiting for review.');
    const current = store.memory(event.targetKey);
    if (!current || current.state !== 'candidate') throw new LearningError('The memory behind this entry is gone.');
    guarded(() => memory.decide({ id: current.id, accept }));
    store.settle({ id, status: accept ? 'applied' : 'rejected', decidedAt: now() });
    changed();
    return row(id);
  }

  function edit({ id, text }: { id: string; text: string }) {
    const event = row(id);
    if (event.kind !== 'memory' || (event.status !== 'applied' && event.status !== 'pending')) throw new LearningError('Only a current memory can be edited.');
    const current = store.memory(event.targetKey);
    if (!current) throw new LearningError('The memory behind this entry is gone.');
    guarded(() => memory.edit({ id: current.id, text, kind: current.kind, conversationId: current.conversationId }));
    const saved = store.memory(current.id)?.text ?? text;
    changed();
    if (event.status === 'pending') { store.retext({ id, text: saved }); return row(id); }
    return record({ action: 'edited', targetKey: current.id, status: 'applied', trigger: 'manual', beforeText: current.text, afterText: saved, sourceConversationId: event.sourceConversationId });
  }

  const reviewDay = () => new Date(now()).toISOString().slice(0, 10);
  return {
    applyProposal, feed, undo, decide, edit,
    get: ({ id }: { id: string }) => row(id),
    attachMessage: (input: { runId: string; conversationId: string; messageId: string }) => { store.attachMessage(input); },
    settings: () => ({ ...store.settings(), reviewsToday: store.reviewsOn(reviewDay()) }),
    saveSettings: (patch: Partial<LearningSettings>) => { store.saveSettings({ ...store.settings(), ...patch }); changed(); },
    reviewsToday: () => store.reviewsOn(reviewDay()),
    reviewApplied: (runId: string) => store.appliedInRun(runId),
    countReview: () => { store.countReview(reviewDay()); },
  };
}
export type LearningService = ReturnType<typeof createLearningService>;
