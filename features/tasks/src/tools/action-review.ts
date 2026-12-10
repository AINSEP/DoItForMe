import { CommandRefusal } from '@difm/commands';
import { command, jsonOutput, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import { z } from 'zod';
import { actionReviewView } from '@difm/contracts';
import { actionItemHref } from '@difm/contracts';
import { redactData } from '@difm/contracts';
import type { ActionReview } from '../adapters/action-items/review-store.ts';

type Ports = { registry: DesktopRegistry; enabled: () => boolean; review: ActionReview; navigate: (page: string) => void };
const reviewQuery = z.strictObject({ offset: z.number().int().nonnegative().optional(), focus: z.uuid().optional() });

export function registerReviewActions({ registry, review, enabled, navigate }: Ports) {
  const pending = (id: string) => {
    const item = review.pendingItem(id);
    if (!item) throw new CommandRefusal('INPUT', 'This proposal is no longer pending.');
    return item;
  };
  registry.register(command({ output: jsonOutput, id: 'actionItems.inspect',
    description: 'Invoke to open the evidence or details panel for a pending Action Item UUID. For read-only evidence without navigation, use actionItems.pending with the proposal ID.',
    input: actionReviewView, risk: 'local-reversible',
    apply: ({ id, view }, caller) => {
      if (caller.actor === 'agent' && !enabled()) throw new CommandRefusal('INPUT', 'Enable Action Items before reviewing proposals.');
      const item = pending(id);
      const page = `${actionItemHref(id).slice(2)}&view=${view}`;
      const open = caller.chatScope?.openPage ?? navigate;
      open(page);
      return caller.actor === 'agent' ? redactData(item) : item;
    },
  }));
  registry.register(command({ output: jsonOutput, id: 'actionItems.list', description: 'Read the pending Action Items from any workspace page in pages of 20. Pass offset for the requested page or focus with a proposal ID. Use actionItems.pending for a link or one proposal by ID. To open the evidence panel, invoke actionItems.inspect.',
    input: reviewQuery, risk: 'read', apply: (input, caller) => {
      if (caller.actor === 'agent') {
        if (!enabled()) throw new CommandRefusal('INPUT', 'Enable Action Items before reviewing proposals.');
      }
      const page = review.listPage(input);
      return caller.actor === 'agent' ? { ...page, items: page.items.map((item) => redactData(item)) } : page;
    } }));
}
