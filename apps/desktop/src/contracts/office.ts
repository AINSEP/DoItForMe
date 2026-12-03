import { z } from 'zod';

export const officeKind = z.enum(['Document', 'Spreadsheet']);
export const officeTitle = z.string().trim().min(1).max(120);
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

export const officePanel = (kind: OfficeKind) => kind === 'Document' ? 'office-docs' : 'office-sheets';
export const officeHref = ({ id, kind }: Pick<OfficeItem, 'id' | 'kind'>) => `#/${officePanel(kind)}?id=${id}`;
export function officeFileKind(item: { name: string; mime: string }): OfficeKind | undefined {
  if (/\.docx$/iu.test(item.name)) return 'Document';
  if (/\.(csv|xlsx)$/iu.test(item.name) || item.mime === 'text/csv') return 'Spreadsheet';
}
