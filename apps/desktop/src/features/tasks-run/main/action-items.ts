import { redactData, redactSecrets } from '../../../contracts/redaction.ts';
import { jsonOutput, command } from '../../../main/commands/actions.ts';
import type { CommandCaller, DesktopRegistry } from '../../../main/commands/service.ts';
import type { ActionReview } from '../../../main/action-items/review-store.ts';
import { actionItemHref, actionItemRoute, actionItemsDecision, actionItemsNeedsPlugin, actionItemsQuery, taskHash } from '../contracts/index.ts';

export function registerActionItemCommands({ registry, review, enabled }: { registry: DesktopRegistry; review: ActionReview; enabled: () => boolean }) {
  const requirePending = ({ id }: { id: string }, caller: CommandCaller) => {
    if (caller.actor === 'agent' && !enabled()) throw new Error('Enable Action Items before reviewing proposals.');
    const item = review.pendingItem(id);
    if (!item) throw new Error('This proposal is no longer pending.');
    return item;
  };
  registry.register(command({ output: jsonOutput, id: 'actionItems.pending', description: 'List pending Action Items and their exact review links from desktop chat. Use before for the next page or id for one pending proposal.',
    input: actionItemsQuery, risk: 'read', apply: ({ id, before }, caller) => {
      if (caller.actor === 'agent' && !enabled()) return actionItemsNeedsPlugin();
      const item = id ? review.pendingItem(id) : undefined;
      const { items, next } = id ? { items: item ? [item] : [], next: undefined } : review.page(before);
      return { href: actionItemRoute, items: items.map((entry) => {
        const value = caller.actor === 'agent' ? redactData(entry) : entry;
        return { ...value, href: actionItemHref(entry.id) };
      }), ...(next ? { next } : {}) };
    } }));
  const decisionIds = ['actionItems.review', 'actionItems.decide'] as const;
  for (const id of decisionIds) registry.register(command({ output: jsonOutput, id: id, description: 'Approve a pending Action Item and create its To-do or Meeting Decision, or dismiss it. Read the queue for the exact proposal ID. Chat decisions require user confirmation.',
    input: actionItemsDecision, risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
    revision: (input, caller) => JSON.stringify(requirePending(input, caller)),
    approval: (input, caller) => {
      const item = requirePending(input, caller);
      const create = item.kind === 'meeting-decision' ? 'Create Meeting Decision' : 'Create To-do';
      const meeting = id === 'actionItems.decide';
      return { title: meeting ? (input.approve ? 'Approve proposal?' : 'Dismiss proposal?') : (input.approve ? create : 'Dismiss Action Item'),
        detail: redactSecrets({ input: [item.title, item.owner, item.dueDate, item.sourceTitle, item.location, item.quote].filter(Boolean).join('\n') }),
        confirmLabel: meeting ? 'Confirm' : (input.approve ? create : 'Dismiss') };
    },
    apply: (input, caller) => {
      requirePending(input, caller);
      const result = review.decide(input, caller);
      return { ...result, href: result.taskId ? taskHash({ id: result.taskId }) : actionItemRoute };
    } }));
}
