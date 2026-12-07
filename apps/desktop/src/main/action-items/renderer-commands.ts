import { z } from 'zod';
import { actionReviewView } from '../../contracts/notes.ts';
import { actionItemHref } from '../../features/tasks-run/contracts/index.ts';
import { redactData } from '../../contracts/redaction.ts';
import { jsonOutput, command } from '../commands/actions.ts';
import type { DesktopRegistry } from '../commands/service.ts';
import type { ActionReview } from './review-store.ts';

type Ports = { registry: DesktopRegistry; enabled: () => boolean; review: ActionReview; navigate: (page: string) => void };
const reviewQuery = z.strictObject({ offset: z.number().int().nonnegative().optional(), focus: z.uuid().optional() });

export function registerReviewActions({ registry, review, enabled, navigate }: Ports) {
  const pending = (id: string) => {
    const item = review.pendingItem(id);
    if (!item) throw new Error('This proposal is no longer pending.');
    return item;
  };
  registry.register(command({ output: jsonOutput, id: 'actionItems.inspect',
    description: 'Invoke to open the evidence or details panel for a pending Action Item UUID. For read-only evidence without navigation, use actionItems.pending with the proposal ID.',
    input: actionReviewView, risk: 'local-reversible',
    apply: ({ id, view }, caller) => {
      if (caller.actor === 'agent' && !enabled()) throw new Error('Enable Action Items before reviewing proposals.');
      const item = pending(id);
      navigate(`${actionItemHref(id).slice(2)}&view=${view}`);
      return caller.actor === 'agent' ? redactData(item) : item;
    },
  }));
  registry.register(command({ output: jsonOutput, id: 'actionItems.list', description: 'Read the pending Action Items from any workspace page in pages of 20. Pass offset for the requested page or focus with a proposal ID. Use actionItems.pending for a link or one proposal by ID. To open the evidence panel, invoke actionItems.inspect.',
    input: reviewQuery, risk: 'read', apply: (input, caller) => {
      if (caller.actor === 'agent') {
        if (!enabled()) throw new Error('Enable Action Items before reviewing proposals.');
      }
      const page = review.listPage(input);
      return caller.actor === 'agent' ? { ...page, items: page.items.map((item) => redactData(item)) } : page;
    } }));
}

