import { actionProposalKind } from '../features/meeting/contracts/index.ts';
import { z } from 'zod';
import { noteId, noteLink, type Note, type NoteDraft, type NoteLink, type NotePage, type NoteSummary } from '@difm/notes';

export const actionItemsPluginId = 'action-items';
export const actionItemsPath = '#/action-items';
export const actionItemPath = ({ id }: { id: string }) => `${actionItemsPath}?item=${id}`;
export function sourcePath({ kind, id }: SourceRef) {
  return kind === 'note' ? `#/notes/${id}` : `#/library/${id}`;
}

export const documentSourceRef = noteLink.extend({ kind: z.enum(['pdf', 'document', 'note']) });
export const sourceRef = documentSourceRef.extend({ kind: z.enum(['pdf', 'document', 'note', 'library']) });
export type SourceRef = z.infer<typeof sourceRef>;
export type DocumentSourceRef = z.infer<typeof documentSourceRef>;
const prefixes: Record<SourceRef['kind'], string> = { pdf: 'PDF', document: 'DOC', note: 'NOTE', library: 'LIB' };
export const sourceReference = ({ kind, id }: SourceRef) => `${prefixes[kind]}:${id}`;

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
export type LinkOption = NoteLink & { title: string };
export type LibraryEntry = DocumentSourceRef & { title: string; image: boolean; format: string; shared?: boolean };
export type LibraryPreview = { title: string; text: string; truncated: boolean; markdown: boolean };
export type NotesMutation = ({ operation: 'create' } & NoteDraft)
  | ({ operation: 'update'; id: string; revision: number } & NoteDraft)
  | { operation: 'remove'; id: string; revision: number };

export const NOTES_CHANNELS = {
  deleteDocument: 'difm:library:delete-document',
  search: 'difm:notes:search', get: 'difm:notes:get', mutate: 'difm:notes:mutate', links: 'difm:notes:links',
  backlinks: 'difm:notes:backlinks', changed: 'difm:notes:changed',
  library: 'difm:library:list', import: 'difm:library:import', preview: 'difm:library:preview',
  image: 'difm:library:image', getDocument: 'difm:library:get-document', editTaskDraft: 'difm:notes:edit-task-draft',
  review: 'difm:action-items:list', inspect: 'difm:action-items:inspect', decide: 'difm:action-items:decide',
} as const;

export interface NotesBridge {
  deleteDocument?: (input: { id: string }) => Promise<void>;
  search(input: { query: string }): Promise<NotePage>;
  get(input: { id: string }): Promise<Note>;
  mutate(input: NotesMutation): Promise<Note | null>;
  links(input: { query: string }): Promise<LinkOption[]>;
  backlinks(input: NoteLink): Promise<NoteSummary[]>;
  listLibrary(input: { query: string }): Promise<LibraryEntry[]>;
  importFile(): Promise<LibraryEntry | null>;
  preview(input: DocumentSourceRef): Promise<LibraryPreview>;
  image(input: { id: string }): Promise<string>;
  getDocument(input: { id: string }): Promise<LibraryEntry>;
  editTaskDraft(input: z.infer<typeof editTaskDraftInput>): Promise<void>;
  listReview(input: ActionReviewQuery): Promise<ActionReviewPage>;
  inspectReview(input: ActionReviewView): Promise<void>;
  decide(input: { id: string; approve: boolean }): Promise<{ taskId: string | null }>;
  onChanged(input: { listener: () => void }): () => void;
}

export const editTaskDraftInput = z.strictObject({
  id: noteId, expected: z.string().max(16_000), content: z.string().trim().min(1).max(16_000),
});
