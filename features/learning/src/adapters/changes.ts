import type { LearningEvent } from '@difm/contracts/learning';
import { curatorUndoPlan, decideCurator } from './curator.js';
import { eventOf, guarded, recordEvent, type LearningContext, type UndoPlan } from './context.js';
import { LearningError } from '../core/learning-error.js';
import { decideSkill, skillUndoPlan } from './skill-changes.js';

import { manualMemoryUndoRefusal } from '../core/learning-i18n.js';

const originalText = (text: string | null) => text?.replace(/\r\n?/gu, '\n').trim();

function undoPlan(ctx: LearningContext, event: LearningEvent): UndoPlan {
  if (event.status !== 'applied') return { refusal: 'Only an applied change can be undone.' };
  if (event.kind === 'curator') return curatorUndoPlan(ctx, event);
  return event.kind === 'skill' ? skillUndoPlan(ctx, event) : memoryUndoPlan(ctx, event);
}

function memoryUndoPlan(ctx: LearningContext, event: LearningEvent): UndoPlan {
  if (ctx.store.wasSavedManually(event.id)) return { refusal: manualMemoryUndoRefusal };
  const current = ctx.store.memory(event.targetKey);
  if (!current || current.state !== 'accepted' || current.text !== originalText(event.afterText) || ctx.store.hasLaterEdit(event.id)) {
    return { refusal: 'This memory has changed since this entry. You can edit the current memory.' };
  }
  if (event.action === 'added') return { apply: () => guarded(() => ctx.memory.delete({ id: current.id })) };
  const text = event.beforeText;
  if (event.action !== 'edited' || text === null) return { refusal: 'This entry cannot be undone.' };
  return { apply: () => guarded(() => ctx.memory.edit({ id: current.id, text, kind: current.kind, conversationId: current.conversationId })) };
}

export function withUndoAvailability(ctx: LearningContext, event: LearningEvent): LearningEvent {
  // A later edit may come from Memory or be outside the current feed filter and page.
  const plan = undoPlan(ctx, event);
  return plan.refusal === manualMemoryUndoRefusal
    ? { ...event, canUndo: false, undoReason: plan.refusal }
    : { ...event, canUndo: plan.apply !== undefined };
}

export function undoEvent(ctx: LearningContext, { id }: { id: string }) {
  const event = eventOf(ctx, id);
  const plan = undoPlan(ctx, event);
  if (!plan.apply) throw new LearningError(plan.refusal);
  plan.apply();
  ctx.store.settle({ id, status: 'undone', decidedAt: ctx.now() });
  ctx.changed();
  return withUndoAvailability(ctx, eventOf(ctx, id));
}

/** A reply can hold more than a feed page once waiting items are accepted, so read them all before undoing any. */
function appliedFromRun({ store }: LearningContext, runId: string) {
  const events: LearningEvent[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const page: { events: LearningEvent[]; nextOffset: number | null } = store.feed({ runId, status: 'applied', offset });
    events.push(...page.events);
    offset = page.nextOffset;
  }
  return events;
}

/** Everything learned from one reply shares its run id. Entries that can no longer be undone are left alone. */
export function undoGroup(ctx: LearningContext, { id }: { id: string }) {
  const { sourceRunId } = eventOf(ctx, id);
  const group = sourceRunId ? appliedFromRun(ctx, sourceRunId) : [eventOf(ctx, id)];
  const undoable = group.filter((event) => undoPlan(ctx, event).apply);
  if (!undoable.length) throw new LearningError('Nothing from this reply can be undone.');
  for (const event of undoable) undoEvent(ctx, { id: event.id });
  return { undone: undoable.length };
}

/** The saved memories that undoing this entry, or its whole reply, would delete for good. */
export function undoDeletes(ctx: LearningContext, { id, group }: { id: string; group: boolean }) {
  const first = eventOf(ctx, id);
  const events = group && first.sourceRunId ? appliedFromRun(ctx, first.sourceRunId) : [first];
  return events.filter((event) => event.kind === 'memory' && event.action === 'added' && undoPlan(ctx, event).apply)
    .map((event) => ({ id: event.id, text: event.afterText ?? '' }));
}

export function decideEvent(ctx: LearningContext, { id, accept }: { id: string; accept: boolean }) {
  const event = eventOf(ctx, id);
  if (event.status !== 'pending') throw new LearningError('This entry is not waiting for review.');
  if (event.kind === 'skill') return decideSkill(ctx, event, accept);
  if (event.kind === 'curator') return decideCurator(ctx, event, accept);
  const current = ctx.store.memory(event.targetKey);
  if (!current || current.state !== 'candidate') throw new LearningError('The memory behind this entry is gone.');
  guarded(() => ctx.memory.decide({ id: current.id, accept }));
  ctx.store.settle({ id, status: accept ? 'applied' : 'rejected', decidedAt: ctx.now() });
  ctx.changed();
  return eventOf(ctx, id);
}

export function editEvent(ctx: LearningContext, { id, text }: { id: string; text: string }) {
  const event = eventOf(ctx, id);
  if (event.kind !== 'memory' || (event.status !== 'applied' && event.status !== 'pending')) throw new LearningError('Only a current memory can be edited.');
  const current = ctx.store.memory(event.targetKey);
  if (!current) throw new LearningError('The memory behind this entry is gone.');
  guarded(() => ctx.memory.edit({ id: current.id, text, kind: current.kind, conversationId: current.conversationId }));
  const saved = ctx.store.memory(current.id)?.text ?? text;
  ctx.changed();
  if (event.status === 'pending') { ctx.store.retext({ id, text: saved }); return eventOf(ctx, id); }
  return recordEvent(ctx, { action: 'edited', targetKey: current.id, status: 'applied', trigger: 'manual', beforeText: current.text, afterText: saved, sourceConversationId: event.sourceConversationId });
}
