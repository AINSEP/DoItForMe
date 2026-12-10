import { eventOf, guarded, LearningError, recordEvent, type LearningContext } from './context.js';

function revert(ctx: LearningContext, event: ReturnType<typeof eventOf>) {
  const current = ctx.store.memory(event.targetKey);
  if (event.action === 'added') {
    if (current && current.text !== event.afterText) throw new LearningError('It changed since it was learned. Edit it instead of undoing.');
    if (current) guarded(() => ctx.memory.delete({ id: current.id }));
    return;
  }
  if (event.action !== 'edited') throw new LearningError('This entry cannot be undone.');
  if (!current || current.text !== event.afterText || event.beforeText === null) throw new LearningError('It changed since. Edit it instead of undoing.');
  const text = event.beforeText;
  guarded(() => ctx.memory.edit({ id: current.id, text, kind: current.kind, conversationId: current.conversationId }));
}

export function undoEvent(ctx: LearningContext, { id }: { id: string }) {
  const event = eventOf(ctx, id);
  if (event.status !== 'applied' || event.kind !== 'memory') throw new LearningError('Only an applied memory change can be undone.');
  revert(ctx, event);
  ctx.store.settle({ id, status: 'undone', decidedAt: ctx.now() });
  ctx.changed();
  return eventOf(ctx, id);
}

export function decideEvent(ctx: LearningContext, { id, accept }: { id: string; accept: boolean }) {
  const event = eventOf(ctx, id);
  if (event.status !== 'pending') throw new LearningError('This entry is not waiting for review.');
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
