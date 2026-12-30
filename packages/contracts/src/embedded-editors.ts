import { sheetLimits } from '@difm/sheets';
import type { WorkbookContent, WorkbookReveal } from '@jini-ai/office/spreadsheets';
import { chartInput as jiniChartInput, rangeInput, sheetPatchSchema } from '@jini-ai/office/spreadsheets/tools';
import { z } from 'zod';
import { editorRevision } from './office.ts';
export { editorRevision };
import { a1Range, editorAddress, sheetName } from './editor-address.ts';

export { a1Range, editorAddress, sheetName } from './editor-address.ts';

export const spreadsheetReference = z.string().regex(/^(LIB|OFFICE):[a-f0-9-]{36}$/u);
export const documentReference = z.string().regex(/^(NOTE|DOC|LIB|OFFICE):[a-f0-9-]{36}$/u);
export const embeddedTitle = z.string().trim().min(1).max(120).optional();

const scalar = z.union([z.string().max(sheetLimits.cellChars), z.number(), z.boolean(), z.null()]);
const formula = z.string().startsWith('=').min(2).max(sheetLimits.formulaChars);
const cell = z.union([scalar, z.strictObject({ formula })]);
const rows = z.array(z.array(cell).min(1).max(sheetLimits.columns)).min(1).max(500);
const edit = z.strictObject({
  sheet: sheetName, row: z.number().int().min(0).max(sheetLimits.rows - 1),
  column: z.number().int().min(0).max(sheetLimits.columns - 1), value: scalar, formula: formula.optional(),
});
export { rangeInput };
export const chartInput = jiniChartInput.extend({ style: jiniChartInput.shape.style.extract(['bar', 'line', 'area', 'pie']) });
import { docSelection } from './live-document.ts';
export { docSelection } from './live-document.ts';
export const docFont = z.enum(['Arial', 'Georgia', 'Verdana', 'Courier New', 'Times New Roman']);
const docStyle = z.string().trim().min(1).max(40);
const html = z.string().max(4_000_000);
const markdown = z.string().trim().min(1).max(40_000);
const section = z.number().int().min(1).max(5_000);

/** An image fetched from a web address, or why it was refused. The address is never repeated back. */
export type ImageUrlResult = { image: string } | { problem: 'https' | 'private' | 'size' | 'type' | 'unreachable' };

export const sheetGrid = z.string().min(2).max(6_000_000);
type JiniPatchSchema = (typeof sheetPatchSchema.options)[number];

function sheetSchema<Op extends JiniPatchSchema['shape']['op']['value']>(op: Op) {
  const schema = sheetPatchSchema.options.find(
    (option): option is Extract<JiniPatchSchema, { shape: { op: z.ZodLiteral<Op> } }> => option.shape.op.value === op,
  );
  if (!schema) throw new Error(`Jini is missing the ${op} schema.`);
  return schema;
}

const format = sheetSchema('sheet.format');
const manageSheet = sheetSchema('sheet.manage_sheet');
export const sheetManageAction = manageSheet.shape.action.extract(['rename', 'move']);
export const sheetDeleteRowsPatch = sheetSchema('sheet.delete_rows');
export const sheetDeleteColumnsPatch = sheetSchema('sheet.delete_columns');

export const embeddedPatch = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('sheet.capture'), grid: sheetGrid }),
  z.strictObject({ op: z.literal('sheet.edit'), edits: z.array(edit).max(sheetLimits.cells) }),
  rangeInput.extend({ op: z.literal('sheet.set_range'), values: rows }),
  z.strictObject({ op: z.literal('sheet.add_rows'), sheet: sheetName.optional(), values: rows }),
  z.strictObject({ op: z.literal('sheet.add_sheet'), name: sheetName }),
  chartInput.extend({ op: z.literal('sheet.add_chart') }),
  format.omit({ borders: true, clearFormatting: true, copyFrom: true }),
  manageSheet.omit({ color: true }).extend({ action: manageSheet.shape.action.extract(['rename', 'move', 'delete']) }),
  sheetDeleteRowsPatch, sheetDeleteColumnsPatch,
  z.strictObject({ op: z.literal('sheet.recalc') }),
  z.strictObject({ op: z.literal('doc.edit'), html, review: z.boolean().optional() }),
  z.strictObject({ op: z.literal('doc.import'), bytes: z.base64().max(7_000_000) }),
  z.strictObject({ op: z.literal('doc.insert'), markdown, afterSection: z.number().int().min(0).max(5_000).optional() }),
  z.strictObject({ op: z.literal('doc.replace_section'), section, markdown }),
  z.strictObject({ op: z.literal('doc.insert_image'), image: z.string().max(2_700_000).regex(/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/iu),
    afterSection: z.number().int().min(0).max(5_000).optional() }),
  z.strictObject({ op: z.literal('doc.rewrite_selection'), expected: z.string().min(1).max(40_000), markdown }),
  z.strictObject({ op: z.literal('doc.replace_text'), find: z.string().min(1).max(2_000), replace: z.string().max(40_000),
    occurrence: z.union([z.literal('all'), z.number().int().min(1).max(5_000)]).optional() }),
  z.strictObject({ op: z.literal('doc.format'), section: section.optional(), bold: z.boolean().optional(), italic: z.boolean().optional(),
    underline: z.boolean().optional(), font: docFont.optional(), align: z.enum(['left', 'center', 'right', 'justify']).optional(),
    // The patcher decides which values documents allow, so its refusal can name the value.
    size: docStyle.describe('Text size such as "14pt" or "18px".').optional(),
    color: docStyle.describe('Text color as #rrggbb, rgb(...) or a color name; "none" removes it.').optional(),
    highlight: docStyle.describe('Highlight as #rrggbb or rgb(...); "none" removes it.').optional(),
    spacing: z.enum(['1', '1.15', '1.5', '2']).optional().describe('Line spacing.') }),
  z.strictObject({ op: z.literal('accept') }),
  z.strictObject({ op: z.literal('undo') }),
]);

export const editorExportInput = editorAddress.extend({
  revision: editorRevision,
  format: z.enum(['csv', 'xlsx', 'docx', 'pdf', 'md', 'html']),
  sheet: sheetName.optional(),
});

export const embeddedCommand = z.discriminatedUnion('type', [
  editorAddress.extend({ type: z.literal('editorOpen') }),
  editorAddress.extend({ type: z.literal('editorPatch'), revision: editorRevision, patch: embeddedPatch.refine((patch) => patch.op !== 'sheet.manage_sheet' || patch.action !== 'delete',
    { message: 'Use the approved worksheet deletion command.' }) }),
  editorAddress.extend({ type: z.literal('editorSelection'), revision: editorRevision, selection: docSelection.nullable() }),
  editorExportInput.extend({ type: z.literal('editorExport') }),
]);

export type EmbeddedPatch = z.infer<typeof embeddedPatch>;
export type EditorAddress = z.infer<typeof editorAddress>;
export type EditorSelection = z.infer<typeof docSelection>;
export type { SheetChart, WorkbookContent, WorkbookReveal } from '@jini-ai/office/spreadsheets';
export type DocumentContent = { kind: 'Document'; html: string };
export type EmbeddedContent = WorkbookContent | DocumentContent;
export type EditorSnapshot = (DocumentContent | (WorkbookContent & { reveal?: WorkbookReveal })) & {
  title: string; revision: number; pending: number; canUndo: boolean; latestEdit?: string;
};
export type EditorDownload = { name: string; mime: string; bytes: Uint8Array };
