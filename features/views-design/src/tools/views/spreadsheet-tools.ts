import { CommandRefusal, defineCommand, jsonOutput, recordedInverse, revisionBinding, type Command } from '@difm/commands';
import { a1Range, chartInput, chatRun, editorAddress, editorRevision, embeddedPatch, officeTarget, sheetDeleteColumnsPatch, sheetDeleteRowsPatch, sheetManageAction, type EditorSnapshot, type ChatRunCaller } from '@difm/contracts';
import type { ToolRegistration, ToolRegistry } from '@jini-ai/core';
import type { WorkbookPort, WorkbookRef } from '@jini-ai/office/spreadsheets';
import { registerSpreadsheetTools, sheetName, type SpreadsheetToolHost } from '@jini-ai/office/spreadsheets/tools';
import { OfficeError } from '@jini-ai/office/storage';
import { numberToABC } from '@univerjs/core';
import { z } from 'zod';
import { activeSheet, address, applyEdit, replyTarget, type Ports } from './embedded-tools.ts';

/** `applied` is the app's own reply to an edit; it carries the recorded undo step. */
type Invocation = { runId: string; signal: AbortSignal; applied?: unknown; append?: { target: Address; snapshot: Extract<EditorSnapshot, { kind: 'Spreadsheet' }>; revision: number; preview?: boolean } };
type Address = z.output<typeof editorAddress>;
type Ref = WorkbookRef & { address: Address; invocation: Invocation };
const unused = () => { throw new Error('This spreadsheet operation is not offered here.'); };

/** Jini's spreadsheet host over the app's embedded editors: same revisions, undo log and size limits. */
function editorHost(ports: Ports, invocations: Map<string, Invocation>): SpreadsheetToolHost {
  const edit = async (ref: Ref, revision: number, { op, ...fields }: { op: string }) => {
    const { runId, signal, append } = ref.invocation;
    if (append?.preview) return { ...append.snapshot, ref };
    // A retry can inspect today's rows, but a write must still match the caller's revision.
    const expected = append?.revision ?? revision;
    ref.invocation.applied = await applyEdit(ports, { kind: 'Spreadsheet', id: op, runId, signal,
      data: { ...fields, ...(ref.address.node ? ref.address : { officeId: ref.address.id }), revision: expected } });
    return ref.invocation.applied as Awaited<ReturnType<WorkbookPort['edit']>>;
  };
  return {
    sheetLimits: { rows: 50_000, columns: 256, cells: 1_000 },
    resolve: async (input, caller) => {
      const invocation = invocations.get(caller.runId)!;
      const selected = invocation.append?.target ?? address(ports, invocation.runId, input, 'Spreadsheet');
      const selection = activeSheet(ports, invocation.runId, selected);
      return { ...selected, ref: { address: selected, invocation } as unknown as WorkbookRef,
        sheet: selection?.sheet, range: selection?.range };
    },
    workbooks: {
      open: async ({ ref }) => {
        const { address: selected, invocation } = ref as Ref;
        const { snapshot } = invocation.append ?? await ports.editors.open(selected);
        address(ports, invocation.runId, selected.node ? selected : { officeId: selected.id }, 'Spreadsheet');
        if (snapshot.kind !== 'Spreadsheet') throw new CommandRefusal('INPUT', 'The editor changed.');
        return { ...snapshot, ref };
      },
      edit: ({ ref, expectedRevision, patch }) => edit(ref as Ref, expectedRevision!, patch),
      undo: ({ ref, expectedRevision }) => edit(ref as Ref, expectedRevision!, { op: 'undo' }),
      create: unused, readRange: unused, accept: unused, inspect: unused, query: unused, importFile: unused, export: unused,
    },
    // The app keeps its own Library, catalog and append commands, so Jini's versions are not offered.

    // The app keeps its own Library and catalog commands, so Jini's versions are not offered.
    sheets: {} as SpreadsheetToolHost['sheets'],
    catalog: unused, load: unused, listLocal: unused, openLocal: unused, saveCopy: unused, saveResult: unused,
  };
}

function jiniTools(ports: Ports) {
  const invocations = new Map<string, Invocation>();
  const registrations = new Map<string, ToolRegistration>();
  registerSpreadsheetTools({ register: (registration: ToolRegistration) => {
    registrations.set(registration.descriptor.id, registration);
  } } as ToolRegistry, editorHost(ports, invocations), { authorize: () => 'allow' });

  const context = (input: unknown, signal: AbortSignal, runId: string) =>
    ({ executionId: runId, principal: { id: 'desktop-operator' }, run: { id: runId }, input, signal });
  let calls = 0;
  const invoke = async (id: string, input: unknown, invocation: Invocation) => {
    const { runId, signal } = invocation;
    const key = `${runId}#${++calls}`;
    invocations.set(key, invocation);
    try {
      const reply = await registrations.get(id)!.handler(context(input, signal, key));
      return reply;
    } catch (error) {
      if (!(error instanceof OfficeError)) throw error;
      // Jini wraps the app's own refusals; hand those back as they were.
      if (error.code === 'io-failed' && error.cause instanceof Error) throw error.cause;
      throw new CommandRefusal('INPUT', error.message, { cause: error });
    } finally { invocations.delete(key); }
  };
  const run = async (id: string, input: unknown, caller: ChatRunCaller) => {
    const { runId, signal } = chatRun(caller);
    const invocation: Invocation = { runId, signal };
    const reply = await invoke(id, input, invocation);
    return invocation.applied ?? reply;
  };
  return { invoke, registration: (id: string) => registrations.get(id)!, run, context };
}

const rowImport = embeddedPatch.options[3].omit({ op: true }).extend(officeTarget.shape).extend({
  revision: editorRevision,
  keyColumns: z.array(z.number().int().min(1).max(100)).min(1).max(5).optional()
    .describe('1-based columns that together identify a row; rows whose key is already there are skipped.'),
  preview: z.boolean().optional().describe('Report what would be appended without writing.'),
});

const keyText = (value: unknown) => value === null || value === undefined || typeof value === 'object' ? '' : String(value).trim();

/**
 * Splits rows into those to append and those already present, by the exact text of the key columns together.
 * A row repeated inside the batch counts as present, so sending the same batch again adds nothing.
 * Returns the reason as text when a row has no usable key.
 */
async function planImport(ports: Ports, runId: string, input: z.output<typeof rowImport>) {
  const { keyColumns } = input;
  const target = address(ports, runId, input, 'Spreadsheet');
  const { snapshot } = await ports.editors.open(target);
  if (snapshot.kind !== 'Spreadsheet') throw new CommandRefusal('INPUT', 'The editor changed.');
  const sheet = input.sheet ?? activeSheet(ports, runId, target)?.sheet;
  if (sheet && !snapshot.workbook.worksheets.some((tab) => tab.name === sheet)) throw new CommandRefusal('INPUT', 'Choose an existing worksheet.');
  // Keep the numeric column in the app's diagnostic. Jini takes column letters.
  input.values.forEach((row, index) => {
    const missing = keyColumns?.find((column) => !keyText(row[column - 1]));
    if (missing) throw new CommandRefusal('INPUT', `Row ${index + 1} has no plain value in key column ${missing}.`);
  });
  return { target, snapshot, sheet };
}

/** Previews and batches with nothing new finish without a write, so a retry never duplicates rows. */
function appendCommand(ports: Ports, jini: Jini) {
  const id = 'sheet.add_rows';
  return ports.scopedCommand({ id, description: 'Append one or more rows of values or formulas to an embedded worksheet.\nUse when: Adding new data rows to the end of a worksheet without overwriting existing rows.\nDon\'t use when: Writing to specific cell coordinates — use sheet.set_range instead; creating a new worksheet tab — use sheet.add_sheet instead.\nArguments: Required revision (integer from sheet.read_range) and values (1-500 rows of scalar or {"formula":"=..."} cells), plus optional id/officeId/node (defaults to active sheet), sheet (worksheet name; defaults to active sheet), keyColumns (1-based columns that together identify a row, such as [1,3], so existing or repeated keys are skipped) and preview (true reports without writing). To import extracted rows, preview with keyColumns first, then repeat without preview; retrying with keyColumns adds nothing twice.\nReturns: Object with id (and officeId or node), revision, pending, and undoable, plus newRows, addedRows and skippedRows when keyColumns or preview is given.\nSide effects: Appends rows to the worksheet at the next revision (undoable). Does not format columns or create a new tab.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, missing spreadsheet, invalid values, or stale revision; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: append spreadsheet rows, add table entries, insert sheet rows. Examples: "Add three new expense rows to my budget sheet"; "Append this week\'s sales to the bottom of the sheet".',
    input: rowImport, inverse: recordedInverse, risk: 'local-reversible',
    run: async ({ data, runId, signal }) => {
      const { keyColumns, preview, ...input } = data;
      const invocation: Invocation = { runId, signal };
      if (!keyColumns && !preview) {
        await jini.invoke(id, input, invocation);
        return invocation.applied;
      }
      const { target, snapshot, sheet } = await planImport(ports, runId, data);
      invocation.append = { target, snapshot, revision: input.revision, preview };
      const reply = await jini.invoke(id, { ...input, sheet, revision: snapshot.revision,
        keyColumns: keyColumns?.map((column) => numberToABC(column - 1)) }, invocation);
      const { skippedRows = [] } = reply as { skippedRows?: number[] };
      const newRows = input.values.length - skippedRows.length;
      // Preserve the result identity carrying the undo step. Previews and empty batches never write.
      return Object.assign(invocation.applied ?? { ...replyTarget(target), revision: snapshot.revision },
        { addedRows: preview ? 0 : newRows, newRows, skippedRows });
    },
  });
}

type Jini = ReturnType<typeof jiniTools>;
const command = defineCommand<ChatRunCaller>();
const anyInput = z.record(z.string(), z.unknown());
const schema = z.object({ properties: z.record(z.string(), z.unknown()) }).loose();
const setRangePatch = embeddedPatch.options[2];

const examples: Record<string, Record<string, unknown>> = {
  'sheet.read_range': { range: 'A1:C10' },
  'sheet.set_range': { revision: 1, range: 'A1:B1', values: [['Item', 'Cost']] },
  'sheet.add_sheet': { revision: 1, name: 'Summary' },
  'sheet.add_chart': { revision: 1, range: 'A1:B4', title: 'Cost by item', style: 'bar' },
  'sheet.format': { revision: 1, range: 'A1:C1', style: { bold: true } },
  'sheet.manage_sheet': { revision: 1, action: 'rename', sheet: 'Sheet1', name: 'Budget' },
  'sheet.delete_rows': { revision: 1, sheet: 'Sheet1', rows: '2:3' },
  'sheet.delete_columns': { revision: 1, sheet: 'Sheet1', columns: 'B:C' },
  'sheet.delete_sheet': { revision: 1, sheet: 'Sheet2' },
  'sheet.recalc': { revision: 1 },
  'sheet.undo': { revision: 2 },
};

function jiniCommand(jini: Jini, id: string) {
  const example = examples[id]!;
  const { descriptor } = jini.registration(id);
  const read = descriptor.readOnly === true;
  const inputSchema = schema.parse(descriptor.inputSchema);
  let description = descriptor.description!;
  if (id === 'sheet.set_range') {
    inputSchema.properties.values = z.toJSONSchema(setRangePatch.shape.values);
    description = description.replace('one or more rows of scalar', '1–500 rows of 1–256 scalar')
      .replace('defaults to active selection).', 'defaults to active selection). The grid ends at column IV and row 50,000.');
  }
  if (id === 'sheet.add_chart') {
    const { style } = chartInput.shape;
    inputSchema.properties.style = z.toJSONSchema(style);
    description = description.replace(/style \([^)]*\)/u, `style (${style.options.map((option) => JSON.stringify(option)).join(', ')})`);
  }
  if (id === 'sheet.manage_sheet') {
    inputSchema.properties.action = z.toJSONSchema(sheetManageAction);
    delete inputSchema.properties.color;
    description = description.replace('Rename, reorder, copy, hide, show or color', 'Rename or reorder')
      .replace('Renaming a tab, moving it, duplicating it, hiding or showing it, or setting its color.', 'Renaming or moving a tab.')
      .replace(/action \("rename".*?plus optional/u, 'action ("rename" or "move"), name for rename, position (0 is first) for move, plus optional');
  }
  if (id === 'sheet.format') {
    delete inputSchema.properties.borders;
    delete inputSchema.properties.clearFormatting;
    delete inputSchema.properties.copyFrom;
    description = description.replace('border, ', '')
      .replace(', adding or removing cell borders', '')
      .replace(/, borders \(sides: [^)]+\)/u, '')
      .replace(/, clearFormatting \([^)]+\), copyFrom \([^)]+\)/u, '');
  }
  return command({ id, description, input: anyInput, example, output: jsonOutput,
    inputSchema: { ...inputSchema, examples: [example] },
    risk: read ? 'read' : 'local-reversible', ...(!read && id !== 'sheet.undo' && { inverse: recordedInverse }),
    apply: (data, caller) => jini.run(id, data, caller),
  });
}

const versioned = officeTarget.extend({ revision: editorRevision });
const sheetTarget = versioned.extend({ sheet: sheetName.optional() });
const span = { start: z.number().int().positive(), count: z.number().int().positive() };
const deletionTarget = versioned.extend({ sheet: sheetName });
const numericDeletion = deletionTarget.extend(span);
const rowDeletion = deletionTarget.extend({ rows: sheetDeleteRowsPatch.shape.rows });
const columnDeletion = deletionTarget.extend({ columns: sheetDeleteColumnsPatch.shape.columns });
const deletions = {
  'sheet.delete_rows': z.union([rowDeletion, numericDeletion]),
  'sheet.delete_columns': z.union([columnDeletion, numericDeletion]),
  'sheet.delete_sheet': deletionTarget,
};
const deletionSchemas = {
  'sheet.delete_rows': rowDeletion.extend(span).partial({ rows: true, start: true, count: true }),
  'sheet.delete_columns': columnDeletion.extend(span).partial({ columns: true, start: true, count: true }),
  'sheet.delete_sheet': deletionTarget,
};

function columnSpan(start: number, end: number, suffix = '') {
  if (end > 256) throw new CommandRefusal('INPUT', 'The range is outside the workbook.');
  return `${numberToABC(start - 1)}${suffix}:${numberToABC(end - 1)}${suffix}`;
}

function deletionInput(id: keyof typeof deletions, data: z.output<(typeof deletions)[keyof typeof deletions]>) {
  if (!('start' in data)) return data;
  const { start, count, ...target } = data;
  const end = start + count - 1;
  if (id === 'sheet.delete_columns') return { ...target, columns: columnSpan(start, end) };
  if (end > 50_000) throw new CommandRefusal('INPUT', 'The range is outside the workbook.');
  return { ...target, rows: `${start}:${end}` };
}

function formatAliases(jini: Jini) {
  const range = sheetTarget.extend({ range: a1Range.optional() });
  const style = range.extend({ bold: z.boolean().optional(), italic: z.boolean().optional(), fontSize: z.number().int().min(6).max(72).optional() });
  const width = sheetTarget.extend({ ...span, pixels: z.number().int().min(20).max(1000) });
  return [
    command({
      id: 'sheet.merge_cells', description: 'Merge a rectangle of worksheet cells, preserving the top-left value.\nExamples: "Merge the selected spreadsheet cells".',
      input: range, inputSchema: z.toJSONSchema(range),
      usageNotes: 'Read the current revision with sheet.read_range. Omit the range to use the active selection.',
      example: { revision: 1, range: 'A1:B1' }, output: jsonOutput,
      risk: 'local-reversible', inverse: recordedInverse,
      apply: (data, caller) => jini.run('sheet.format', { ...data, merge: true }, caller),
    }),
    command({
      id: 'sheet.style', description: 'Set bold, italic or font size on a worksheet range.\nExamples: "Make cell A1 bold".',
      input: style, inputSchema: z.toJSONSchema(style),
      usageNotes: 'Read the current revision with sheet.read_range and supply at least one font setting.',
      example: { revision: 1, range: 'A1', bold: true }, output: jsonOutput,
      risk: 'local-reversible', inverse: recordedInverse,
      apply: ({ bold, italic, fontSize, ...data }, caller) => jini.run('sheet.format', {
        ...data, style: { bold, italic, fontSize },
      }, caller),
    }),
    command({
      id: 'sheet.set_column_width', description: 'Resize consecutive worksheet columns. Start is one-based and count is the number of columns.\nExamples: "Set column B to 120 pixels wide".',
      input: width, inputSchema: z.toJSONSchema(width),
      usageNotes: 'Read the current revision with sheet.read_range. Column A is 1 and width must be 20–1,000 pixels.',
      example: { revision: 1, start: 1, count: 5, pixels: 140 }, output: jsonOutput,
      risk: 'local-reversible', inverse: recordedInverse,
      apply: ({ start, count, pixels, ...data }, caller) => jini.run('sheet.format', {
        ...data, range: columnSpan(start, start + count - 1, '1'), columnWidth: pixels,
      }, caller),
    }),
  ];
}

/** Deletions keep the app's approval card, bound to the workbook revision it was shown for. */
function deletionCommand(ports: Ports, jini: Jini, id: keyof typeof deletions) {
  const input = deletions[id];
  const { descriptor, summarizeApproval } = jini.registration(id);
  const title = `${String(descriptor.metadata?.['title'])}?`;
  const locate = async (data: z.output<typeof input>, caller: ChatRunCaller) => {
    const { runId } = chatRun(caller);
    const selected = address(ports, runId, data, 'Spreadsheet');
    const { snapshot } = await ports.editors.open(selected);
    return { selected, snapshot };
  };
  const describe = async (data: z.output<typeof input>, caller: ChatRunCaller) => {
    const { runId, signal } = chatRun(caller);
    return (await summarizeApproval!(jini.context(deletionInput(id, data), signal, runId)))!;
  };
  const description = descriptor.description!
    .replace('formulas, charts,', 'formulas,')
    .replace(', a remaining formula uses only deleted cells', '')
    .replace(/ A chart that plots [^.]+\. Asks for approval first\./u, ' Refuses to move or remove chart data. Asks for approval first.');
  return command({
    id, description, input, inputSchema: z.toJSONSchema(deletionSchemas[id]),
    example: examples[id] as z.input<typeof input>, output: jsonOutput, inverse: recordedInverse,
    risk: 'local-reversible', agentNeedsPerson: true,
    approvalCopy: { title, summary: 'This removes the selection from the workbook. It can be undone.', actionVerb: 'Delete' },
    approvalBinding: revisionBinding('2', id, input, async (data, caller: ChatRunCaller) => {
      const { selected, snapshot } = await locate(data, caller);
      if (snapshot.revision !== data.revision) throw new CommandRefusal('INPUT', 'Read the current workbook revision before deleting cells.');
      return JSON.stringify([selected.id, selected.node, snapshot.revision]);
    }),
    approval: async (data, caller) => {
      const { selected } = await locate(data, caller);
      const name = selected.node ?? ports.editors.officeItem(selected.id).title;
      const { summary, facts } = await describe(data, caller);
      const detail = id === 'sheet.delete_sheet' ? summary
        : `${id === 'sheet.delete_rows' ? 'Rows below the selection shift up' : 'Columns after the selection shift left'}. Formulas that refer only to deleted cells will show #REF!. If this would move or remove chart data, the edit is refused.`;
      return { title, confirmLabel: 'Delete', detail,
        rows: [{ label: 'Workbook', value: name }, ...(facts ?? []).map(({ label, value }) => ({ label, value: String(value) }))] };
    },
    apply: (data, caller) => jini.run(id, deletionInput(id, data), caller),
  });
}

/** Jini names these when it registers them, so the parity gate cannot read them from this source. */
export { jiniSheetCommandIds } from './spreadsheet-command-ids.ts';

/** The assistant's sheet commands, registered by Jini. Appending stays the app's own command, which can preview. */
/** The assistant's sheet commands, registered by Jini. The host keeps the preview reply because it carries the app's row counts. */
export function sheetTools(ports: Ports): Command<ChatRunCaller>[] {
  const jini = jiniTools(ports);
  return [
    jiniCommand(jini, 'sheet.read_range'),
    jiniCommand(jini, 'sheet.set_range'),
    appendCommand(ports, jini),
    ...['sheet.add_sheet', 'sheet.add_chart', 'sheet.format', 'sheet.manage_sheet'].map((id) => jiniCommand(jini, id)),
    ...formatAliases(jini),
    ...(Object.keys(deletions) as (keyof typeof deletions)[]).map((id) => deletionCommand(ports, jini, id)),
    jiniCommand(jini, 'sheet.recalc'),
    jiniCommand(jini, 'sheet.undo'),
  ];
}
