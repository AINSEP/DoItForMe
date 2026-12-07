import { z } from 'zod';
import type { SourceRef } from './notes.ts';

export const actionProposalKind = z.enum(['todo', 'meeting-decision']);
export const actionItemsPluginId = 'action-items';
export function sourcePath({ kind, id }: SourceRef) {
  return kind === 'note' ? `#/notes/${id}` : `#/library/${id}`;
}

export const actionItem = z.strictObject({
  kind: actionProposalKind.default('todo'),
  title: z.string().trim().min(1).max(120),
  owner: z.string().trim().min(1).max(160).nullable(),
  dueDate: z.iso.date().nullable(),
  quote: z.string().trim().min(4).max(1_200),
  location: z.string().trim().max(180),
  page: z.number().int().min(1).max(500).nullable(),
});
export type ActionItem = z.infer<typeof actionItem>;
export type ActionCandidate = ActionItem & { id: string; source: SourceRef; sourceTitle: string; taskId: string | null };
export const actionReviewView = z.strictObject({ id: z.uuid(), view: z.enum(['evidence', 'details']) });
export type ActionReviewView = z.infer<typeof actionReviewView>;
export type ActionReviewQuery = { offset?: number; focus?: string };
export type ActionReviewPage = { items: ActionCandidate[]; offset: number; total: number };
