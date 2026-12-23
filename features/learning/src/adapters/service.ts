import type { LearningEvent, LearningFeedPage, LearningSettings } from '@difm/contracts/learning';
import { decideEvent, editEvent, undoDeletes, undoEvent, undoGroup, withUndoAvailability } from './changes.js';
import { curateSkills } from './curator.js';
import { eventOf, type LearningContext, type LearningSkills } from './context.js';
import { applyProposal, backfill } from './proposals.js';
import { isLearnedText, recordSkillProposal, settleSkillReview, type SkillProposed } from './skill-changes.js';

export { LearningError, type LearningMemory, type LearningSkills } from './context.js';
export type { SkillProposed } from './skill-changes.js';
export type { CuratorResult } from './curator.js';
export type { ProposalResult } from './proposals.js';

function receiptStatus(ctx: LearningContext, event: LearningEvent): LearningEvent {
  if (event.status !== 'pending' || event.action !== 'added' || event.kind !== 'memory') return event;
  // Memory also lets the owner decide directly. Show the current state in chat.
  const current = ctx.store.memory(event.targetKey);
  if (current?.state === 'candidate') return event;
  return { ...event, status: current ? 'applied' : 'rejected', canUndo: false };
}

function skillService(ctx: LearningContext) {
  return {
    connectSkills: (skills: LearningSkills) => { ctx.skills = skills; },
    skillProposed: (input: SkillProposed) => recordSkillProposal(ctx, input),
    skillDecided: (input: Parameters<typeof settleSkillReview>[1]) => settleSkillReview(ctx, input),
    learnedText: (key: string, text: string) => isLearnedText(ctx, key, text),
    typedMessage: (messageId: string) => { ctx.store.addTyped(messageId); },
    wasTyped: (messageId: string) => ctx.store.typed(messageId),
  };
}

function curatorService(ctx: LearningContext) {
  let lastPass = -Infinity;
  return {
    curate: () => curateSkills(ctx),
    /** The background pass: once a day while the app is used, and not while learning is paused. */
    curateIfDue: () => {
      if (!ctx.skills || ctx.store.settings().paused || ctx.now() - lastPass < 86_400_000) return;
      lastPass = ctx.now();
      curateSkills(ctx);
    },
  };
}

export function createLearningService(ctx: LearningContext) {
  const { store, now, changed } = ctx;
  const day = () => new Date(now()).toISOString().slice(0, 10);
  return {
    memorySavedManually: (id: string) => store.markManualSave(id, now()),
    applyProposal: (input: Parameters<typeof applyProposal>[1]) => applyProposal(ctx, input),
    feed: (input: { status?: string; kind?: string; query?: string; messageId?: string; runId?: string; targetKey?: string; offset?: number }): LearningFeedPage => {
      backfill(ctx);
      const page = store.feed(input);
      const events = page.events.map((event) => withUndoAvailability(ctx, event));
      return { ...page, events: input.runId ? events.map((event) => receiptStatus(ctx, event)) : events, pendingCount: store.pendingCount() };
    },
    undo: (input: { id: string }) => undoEvent(ctx, input),
    undoGroup: (input: { id: string }) => undoGroup(ctx, input),
    undoDeletes: (input: { id: string; group: boolean }) => undoDeletes(ctx, input),
    decide: (input: { id: string; accept: boolean }) => decideEvent(ctx, input),
    edit: (input: { id: string; text: string }) => editEvent(ctx, input),
    get: ({ id }: { id: string }) => withUndoAvailability(ctx, eventOf(ctx, id)),
    attachMessage: (input: { runId: string; conversationId: string; messageId: string }) => { store.attachMessage(input); },
    settings: () => ({ ...store.settings(), reviewsToday: store.reviewsOn(day()) }),
    saveSettings: (patch: Partial<LearningSettings>) => { store.saveSettings({ ...store.settings(), ...patch }); changed(); },
    reviewApplied: (runId: string) => store.appliedInRun(runId),
    /** True when the assistant already saved or proposed something in this very turn. */
    // A refusal also resolves the attempt so background review cannot retry it.
    alreadyLearned: (runId: string) => store.handledInRun(runId),
    countReview: () => { store.countReview(day()); },
    ...skillService(ctx),
    ...curatorService(ctx),
  };
}
export type LearningService = ReturnType<typeof createLearningService>;
