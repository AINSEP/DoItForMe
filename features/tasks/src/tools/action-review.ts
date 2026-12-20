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
    description: 'Open the evidence or details panel in the workspace for a pending Action Item proposal.\nUse when: navigating the user to review the evidence or details view of a pending Action Item by its UUID.\nDon\'t use when: reading a single proposal’s evidence without navigating — use actionItems.pending instead; or listing pending proposals in pages — use actionItems.list instead.\nArguments: id (pending Action Item UUID from actionItems.list) and view ("evidence" | "details" per actionReviewView).\nReturns: Matching pending Action Item object (redacted for agent callers).\nSide effects: Navigates the desktop workspace to the Action Item’s requested view panel; does not approve, dismiss, or alter proposals.\nFails when: Action Items is disabled for an agent caller, proposal is no longer pending, or input fails validation (INPUT); or undo is running (BUSY).\nKeywords: inspect action item, open proposal evidence, view action details. Examples: "Open the evidence panel for this action item"; "Show me the details of that pending proposal."',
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
  registry.register(command({ output: jsonOutput, id: 'actionItems.list', description: 'List pending Action Item proposals from any workspace page in pages of 20.\nUse when: browsing pending Action Items or locating a proposal UUID before calling actionItems.pending or actionItems.inspect.\nDon\'t use when: reading one proposal or its link by ID — use actionItems.pending instead; or opening the evidence/details UI panel — use actionItems.inspect instead.\nArguments: Optional offset (non-negative integer for pagination) and optional focus (proposal UUID to center on).\nReturns: Paged result object containing items (up to 20 pending Action Items, redacted for agent callers) and pagination metadata.\nSide effects: None; read-only.\nFails when: Action Items is disabled for an agent caller or input fails validation (INPUT), or command is unavailable (UNAVAILABLE).\nKeywords: list action items, pending proposals, review queue. Examples: "Show me my pending action items"; "List the next page of proposals awaiting review."',
    input: reviewQuery, risk: 'read', apply: (input, caller) => {
      if (caller.actor === 'agent') {
        if (!enabled()) throw new CommandRefusal('INPUT', 'Enable Action Items before reviewing proposals.');
      }
      const page = review.listPage(input);
      return caller.actor === 'agent' ? { ...page, items: page.items.map((item) => redactData(item)) } : page;
    } }));
}
