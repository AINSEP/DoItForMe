import { revisionBinding, CommandRefusal } from '@difm/commands';
import { command, jsonOutput, type TaskCommandCaller as CommandCaller, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import { redactData, redactSecrets } from '@difm/contracts';
import type { ActionReview } from '../adapters/action-items/review-store.ts';
import { actionItemHref, actionItemRoute, actionItemsDecision, actionItemsNeedsPlugin, actionItemsQuery, taskHash } from '@difm/contracts';

export function registerActionItemCommands({ registry, review, enabled }: { registry: DesktopRegistry; review: ActionReview; enabled: () => boolean }) {
  const requirePending = ({ id }: { id: string }, caller: CommandCaller) => {
    if (caller.actor === 'agent' && !enabled()) throw new CommandRefusal('INPUT', 'Enable Action Items before reviewing proposals.');
    const item = review.pendingItem(id);
    if (!item) throw new CommandRefusal('INPUT', 'This proposal is no longer pending.');
    return item;
  };
  registry.register(command({ output: jsonOutput, id: 'actionItems.pending', description: 'List pending Action Item proposals extracted from documents and notes along with their review links.\nUse when: Reviewing pending To-do or Meeting Decision proposals, paging through the Action Items review queue, or fetching the exact proposal id needed for actionItems.decide.\nDon\'t use when: Approving or dismissing a proposal — use actionItems.decide instead; listing already-created tasks — use task.list instead.\nArguments: id (optional specific proposal ID to fetch one pending item), before (optional numeric row cursor from the previous response’s next field to fetch the next page of up to 25 items).\nReturns: Object { href, items: [{ id, kind, title, owner, dueDate, quote, location, page, source, sourceTitle, taskId, href }], next? } (or a plugin-required notice if the Action Items plugin is disabled for the agent; items are redacted for agent callers).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid id/before arguments, or UNAVAILABLE if disabled.\nKeywords: pending action items, review extracted tasks, action item queue. Examples: "Show my pending action items waiting for review"; "Check the next page of extracted meeting action items".',
    input: actionItemsQuery, risk: 'read', apply: ({ id, before }, caller) => {
      if (caller.actor === 'agent' && !enabled()) return actionItemsNeedsPlugin();
      const item = id ? review.pendingItem(id) : undefined;
      const { items, next } = id ? { items: item ? [item] : [], next: undefined } : review.page(before);
      return { href: actionItemRoute, items: items.map((entry) => {
        const value = caller.actor === 'agent' ? redactData(entry) : entry;
        return { ...value, href: actionItemHref(entry.id) };
      }), ...(next ? { next } : {}) };
    } }));
  registry.register(command({ output: jsonOutput, id: 'actionItems.decide', approvalCopy: { title: 'Decide this proposal?', summary: 'Creates the to-do or decision, or moves the proposal to Trash if you dismiss it.', actionVerb: 'Confirm' }, description: 'Approve a pending Action Item proposal to create its To-do or Meeting Decision, or dismiss it.\nUse when: Acting on a specific pending proposal whose exact id was obtained from actionItems.pending.\nDon\'t use when: Reading pending proposals first — use actionItems.pending instead; creating a plain user-requested To-do directly — use task.create instead.\nArguments: id (required exact pending proposal ID from actionItems.pending), approve (required boolean: true to create the To-do or Meeting Decision, false to dismiss the proposal).\nReturns: Object { taskId: string | null, href } linking to the newly created task when approved or back to the Action Items route when dismissed.\nSide effects: Creates a task record when approve is true or marks/trashes the proposal as dismissed when approve is false. Requires owner confirmation in chat (external risk for agent with revision-bound preview; local-reversible for user).\nFails when: Throws CommandRefusal with code INPUT if Action Items plugin is disabled for the agent, the proposal is no longer pending, or arguments are invalid; CHANGED if the proposal changed during approval; CommandApprovalError if declined/cancelled; Error if proposal is unavailable or already reviewed; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: approve action item, dismiss extracted task, decide meeting decision. Examples: "Approve that extracted action item and turn it into a to-do"; "Dismiss this duplicate action item proposal".',
    input: actionItemsDecision, risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
    approvalBinding: revisionBinding('1', 'actionItems.decide', actionItemsDecision, (input, caller) => JSON.stringify(requirePending(input, caller))),
    approval: (input, caller) => {
      const item = requirePending(input, caller);
      const create = item.kind === 'meeting-decision' ? 'Create Meeting Decision' : 'Create To-do';
      return { title: input.approve ? create : 'Dismiss proposal?',
        detail: (input.approve ? '' : 'It moves to Trash, where you can restore it.\n\n')
          + redactSecrets({ input: [item.title, item.owner, item.dueDate, item.sourceTitle, item.location, item.quote].filter(Boolean).join('\n') }),
        confirmLabel: input.approve ? create : 'Dismiss' };
    },
    apply: (input, caller) => {
      requirePending(input, caller);
      const result = review.decide(input, caller);
      return { ...result, href: result.taskId ? taskHash({ id: result.taskId }) : actionItemRoute };
    } }));
}
