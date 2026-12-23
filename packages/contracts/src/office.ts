import { z } from 'zod';
import { editorAddress } from './editor-address.js';
import { QueryParams } from './query-params.js';
import type { LibraryItem } from './library-model.js';

export const officeKind = z.enum(['Document', 'Spreadsheet']);
/** As long as a note title, because a quick note shares its title with the Notes page. */
export const officeTitleLimit = 160;
export const officeTitle = z.string().trim().min(1).max(officeTitleLimit);
const id = z.uuid();
const target = z.strictObject({ id, revision: z.number().int().positive() });
export const officeCommand = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), kind: officeKind, search: z.string().trim().max(240).optional(), trash: z.boolean().optional() }),
  z.strictObject({ type: z.literal('create'), kind: officeKind, title: officeTitle, quickNote: z.boolean().optional() }),
  z.strictObject({ type: z.literal('library'), id }),
  z.strictObject({ type: z.literal('open'), id }),
  target.extend({ type: z.literal('rename'), title: officeTitle }),
  target.extend({ type: z.literal('duplicate') }),
  target.extend({ type: z.literal('trash'), trashed: z.boolean() }),
]);
export type OfficeCommand = z.infer<typeof officeCommand>;
export type OfficeKind = z.infer<typeof officeKind>;
export type OfficeItem = {
  id: string; kind: OfficeKind; title: string; quickNote: boolean; revision: number; trashed: boolean;
  updated: number; opened: number; reference?: string; noteRevision?: number | null;
};
export type OfficeReply<T extends OfficeCommand> = T extends { type: 'list' } ? OfficeItem[] : OfficeItem;

export const officePanel = (kind: OfficeKind): 'office-docs' | 'office-sheets' => kind === 'Document' ? 'office-docs' : 'office-sheets';
export const officeHref = ({ id, kind }: Pick<OfficeItem, 'id' | 'kind'>) => `#/${officePanel(kind)}?id=${id}`;
export function officeFileKind(item: { name: string; mime: string }): OfficeKind | undefined {
  if (/\.docx$/iu.test(item.name)) return 'Document';
  if (/\.(csv|xlsx)$/iu.test(item.name) || item.mime === 'text/csv') return 'Spreadsheet';
}

/** Batch 2 Documents contributes workbook operations. Office owns the session and catalog. */
export interface OfficeDocumentsPort<Worksheet, Workbook> {
  emptyWorksheet(): Worksheet;
  openWorkbook(input: { id: string }): Promise<Workbook>;
  originalWorkbook(item: LibraryItem): Promise<Uint8Array | undefined>;
}

/** A host supplies the editor renderer without the Office UI knowing which slice implements it. */
export type OfficeEditorInput<Content> = {
  item: OfficeItem;
  extra?: Content;
};
export type OfficeDocumentsSlot<Content> = (input: OfficeEditorInput<Content>) => Content;
export interface OfficeCatalogPort {
  list(command: Extract<OfficeCommand, { type: 'list' }>): Promise<OfficeItem[]>;
  onChanged(input: { listener: () => void }): () => void;
}

export type LiveEditorRead = { address: z.infer<typeof editorAddress>; type: 'read'; waitForEditor?: true };
export type DraftRevision = { revision: number; storedRevision: number; dirty: boolean };
export interface OfficeSession<Signal> {
  open(input: {
    navigate: () => void; activate: () => void; documentId?: string; signal: Signal;
    waitForDocument?: (input: LiveEditorRead, signal: Signal) => Promise<DraftRevision | undefined>;
  }): Promise<void>;
  recordDraft(run: object, address: z.infer<typeof editorAddress>, before: DraftRevision, after: DraftRevision): void;
  ownsDraft(run: object, address: z.infer<typeof editorAddress>, draft: DraftRevision): boolean;
}

export function currentOfficeId(hash: string) {
  const [path, query] = hash.replace(/^#\/?/u, '').split('?');
  if (path !== 'office-docs' && path !== 'office-sheets') return undefined;
  return id.safeParse(new QueryParams(query).get('id')).data;
}

export function legacyOfficeRoute(hash: string) {
  const [route] = hash.replace(/^#\/?/u, '').split('?');
  if (route === 'sheets') return '#/office-sheets';
  if (route === 'notes') return '#/office-docs';
  const match = /^notes\/([a-f0-9-]{36})$/iu.exec(route ?? '');
  const key = id.safeParse(match?.[1]).data;
  if (key) return officeHref({ id: key, kind: 'Document' });
}

/** Read-only Library surface used to discover and open Office file associations. */
export interface OfficeLibraryPort {
  get(input: { id: string }): LibraryItem | undefined;
  list(input: { kinds: ('document' | 'other')[]; offset: number; limit: number }): { items: LibraryItem[]; more: boolean };
}

export const officeTarget = editorAddress.partial().extend({ officeId: id.optional() });

export function parseOfficeTarget({ id, officeId, node }: z.output<typeof officeTarget>) {
  if (officeId && node) throw new Error('Use officeId for an Office file, or id and node for an embedded editor.');
  if (officeId && id && officeId !== id) throw new Error('id and officeId must name the same Office file.');
  return { id: officeId ?? id, node, explicitOffice: Boolean(officeId) };
}
export const editorRevision = z.number().int().positive();
export const officeExportFile = z.strictObject({
  libraryId: z.uuid(), name: z.string(), reference: z.string(), path: z.string(),
});
