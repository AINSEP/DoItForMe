import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import type { bindDesktopConfirmation } from '../external-mcp-confirmation.ts';
import type { ActionReview } from './review-store.ts';
import type { ScopeLookup } from './source.ts';

const decision = z.strictObject({ id: z.uuid(), approve: z.boolean() });
const policy = { authorize: ({ principal }: { principal: { id: string } }) =>
  principal.id === 'desktop-operator' ? 'allow' as const : 'deny' as const };

export function buildActionReviewTools({ review, confirm, scopeOf, enabled }: {
  enabled: () => boolean; review: ActionReview; confirm: ReturnType<typeof bindDesktopConfirmation>; scopeOf: ScopeLookup;
}): ToolRegistration[] {
  const ask = confirm({ label: 'action item review', confirmation: 'Confirm this decision for the pending Action Item.' });
  const pending = (runId: string) => {
    const scope = scopeOf({ runId });
    if (!enabled() || !scope?.pageContext) throw new ToolInputError({ message: 'Enable Action Items and use an active desktop chat to review the pending queue.' });
    return review.list();
  };
  return [{
    descriptor: { id: 'list_pending_action_items', description: 'List pending Action Items in display order when the user asks to review their queue.',
      readOnly: true, inputSchema: z.toJSONSchema(z.strictObject({})) },
    policy,
    handler: async ({ run }) => pending(run.id).map(({ id, title, owner, dueDate }) => ({ id, title, owner, dueDate })),
  }, {
    descriptor: { id: 'review_action_item', description: 'Approve or dismiss a pending Action Item by ID. The user must confirm. List the pending queue before choosing an item.',
      readOnly: false, inputSchema: z.toJSONSchema(decision) },
    policy,
    handler: async ({ input, run, signal }, options) => {
      const choice = decision.parse(input);
      const proposal = pending(run.id).find(({ id }) => id === choice.id);
      if (!proposal) throw new ToolInputError({ message: 'This proposal is no longer pending.' });
      const { confirmed } = await ask({ context: { run, signal, onApprovalStateChange: options?.onApprovalStateChange },
        request: { remoteName: 'review_action_item', arguments: { title: proposal.title, decision: choice.approve ? 'Create To-do' : 'Dismiss' } } });
      if (!confirmed) return { status: 'declined' };
      signal.throwIfAborted();
      if (!pending(run.id).some(({ id }) => id === choice.id)) return { status: 'already reviewed' };
      return { status: 'reviewed', ...review.decide(choice, { actor: 'agent', turn: run.id }) };
    },
  }];
}
