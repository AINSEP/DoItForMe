import { actionProposalKind } from '../features/meeting/contracts/index.ts';
import { z } from 'zod';
import { noteId, type SourceRef, type LibraryEntry, type NotesLibraryPreview as LibraryPreview, type DocumentSourceRef, type NotesOperations } from '@difm/contracts';
export { documentSourceRef, sourceRef, sourceReference, editTaskDraftInput, type SourceRef, type DocumentSourceRef, type LinkOption, type LibraryEntry, type NotesLibraryPreview as LibraryPreview, type NotesMutation } from '@difm/contracts';

export const actionItemsPluginId = 'action-items';
export function sourcePath({ kind, id }: SourceRef) {
  return kind === 'note' ? `#/notes/${id}` : `#/library/${id}`;
}

export function documentReferences({ prompt }: { prompt: string }) {
  const matches = prompt.matchAll(/\b(DOC|NOTE):([a-f0-9-]{36})\b/gu);
  const refs = new Set<string>();
  for (const [, prefix, id] of matches) {
    if (noteId.safeParse(id).success) refs.add(`${prefix}:${id}`);
    if (refs.size === 20) break;
  }
  return [...refs];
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
export const NOTES_CHANNELS = {
  deleteDocument: 'difm:library:delete-document',
  search: 'difm:notes:search', get: 'difm:notes:get', mutate: 'difm:notes:mutate', links: 'difm:notes:links',
  backlinks: 'difm:notes:backlinks', changed: 'difm:notes:changed',
  library: 'difm:library:list', import: 'difm:library:import', preview: 'difm:library:preview',
  image: 'difm:library:image', getDocument: 'difm:library:get-document', editTaskDraft: 'difm:notes:edit-task-draft',
  review: 'difm:action-items:list', inspect: 'difm:action-items:inspect', decide: 'difm:action-items:decide',
} as const;

export interface NotesBridge extends NotesOperations {
  deleteDocument?: (input: { id: string }) => Promise<void>;
  importFile(): Promise<LibraryEntry | null>;
  preview(input: DocumentSourceRef): Promise<LibraryPreview>;
  getDocument(input: { id: string }): Promise<LibraryEntry>;
  listReview(input: ActionReviewQuery): Promise<ActionReviewPage>;
  inspectReview(input: ActionReviewView): Promise<void>;
  decide(input: { id: string; approve: boolean }): Promise<{ taskId: string | null }>;
}
