import type { LearningFeedPage, LearningSettings } from '@difm/contracts/learning';
import { decideEvent, editEvent, undoEvent, withUndoAvailability } from './changes.js';
import { eventOf, type LearningContext } from './context.js';
import { applyProposal, backfill } from './proposals.js';

export { LearningError, type LearningMemory } from './context.js';
export type { ProposalResult } from './proposals.js';

export function createLearningService(ctx: LearningContext) {
  const { store, now, changed } = ctx;
  const day = () => new Date(now()).toISOString().slice(0, 10);
  return {
    applyProposal: (input: Parameters<typeof applyProposal>[1]) => applyProposal(ctx, input),
    feed: (input: { status?: string; kind?: string; query?: string; messageId?: string; offset?: number }): LearningFeedPage => {
      backfill(ctx);
      const page = store.feed(input);
      return { ...page, events: page.events.map((event) => withUndoAvailability(ctx, event)), pendingCount: store.pendingCount() };
    },
    undo: (input: { id: string }) => undoEvent(ctx, input),
    decide: (input: { id: string; accept: boolean }) => decideEvent(ctx, input),
    edit: (input: { id: string; text: string }) => editEvent(ctx, input),
    get: ({ id }: { id: string }) => withUndoAvailability(ctx, eventOf(ctx, id)),
    attachMessage: (input: { runId: string; conversationId: string; messageId: string }) => { store.attachMessage(input); },
    settings: () => ({ ...store.settings(), reviewsToday: store.reviewsOn(day()) }),
    saveSettings: (patch: Partial<LearningSettings>) => { store.saveSettings({ ...store.settings(), ...patch }); changed(); },
    reviewApplied: (runId: string) => store.appliedInRun(runId),
    /** True when the assistant already saved or proposed something in this very turn. */
    alreadyLearned: (runId: string) => store.addedInRun(runId) > 0,
    countReview: () => { store.countReview(day()); },
  };
}
export type LearningService = ReturnType<typeof createLearningService>;
