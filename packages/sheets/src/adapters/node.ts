import { setImmediate } from 'node:timers/promises';
import { createNodeWorkerFactory, createNodeWorkerScheduler, createQueuedWorkerCapacity, runInWorkerSandbox } from '@jini-ai/sandbox/node-worker';
import { sheetLimits } from '../limits.js';
import type { SheetCodec, SheetEdit, Worksheet } from '../ports.js';
import { encodeResult, readCsv, saveCsv } from './csv.js';
import { packWorksheets, unpackWorksheets } from './workbook.js';
import type { XlsxReply, XlsxRequest, XlsxResult } from './xlsx-worker.js';

const workerEntry = new URL('./xlsx-worker.js', import.meta.url);
const workerFactory = createNodeWorkerFactory({ env: process.env.TZ === undefined ? {} : { TZ: process.env.TZ } });
const scheduler = createNodeWorkerScheduler({});
// Hold worker slots through teardown. Bound the waiters too, since each retains its workbook input.
const capacity = createQueuedWorkerCapacity({ maxConcurrent: 2, maxQueued: 5 });

function runXlsx<Job extends XlsxRequest>(input: Job): Promise<XlsxResult<Job['operation']>> {
  return runInWorkerSandbox({
    workerEntry, workerFactory, scheduler, input, capacity,
    errorLabel: 'Spreadsheet',
    defaultTimeoutMs: 30_000,
    defaultResourceLimits: { maxOldGenerationSizeMb: 384 },
    decodeResult: ({ message }) => {
      const reply = message as XlsxReply;
      if (reply?.ok !== true || reply.operation !== input.operation) throw new Error('Invalid spreadsheet worker reply.');
      return reply.result as XlsxResult<Job['operation']>;
    },
  });
}

export function writeSheetRows(input: Extract<XlsxRequest, { operation: 'write' }>['input']) {
  return runXlsx({ operation: 'write', input });
}

export async function exportXlsx(sheets: Worksheet[], original?: Uint8Array, grid?: string) {
  if (original) checkBytes({ bytes: original });
  return runXlsx({ operation: 'export', input: { sheets: packWorksheets(sheets), original: original && xlsxBytes(original), grid } });
}

// Clone only the file's bytes when the input is a view over a larger backing allocation.
function xlsxBytes(bytes: Uint8Array) {
  return bytes.buffer instanceof ArrayBuffer && bytes.byteLength === bytes.buffer.byteLength ? bytes : Uint8Array.from(bytes);
}

export { createDuckDbAnalysis } from './duckdb.js';

function checkBytes({ bytes }: { bytes: Uint8Array }) {
  if (bytes.byteLength > sheetLimits.bytes) throw new Error('Open a spreadsheet up to 12 MB.');
}

function validContent({ value, formula }: Pick<SheetEdit, 'value' | 'formula'>) {
  return (typeof value !== 'number' || Number.isFinite(value))
    && (typeof value !== 'string' || value.length <= sheetLimits.cellChars)
    && (formula === undefined || (formula.startsWith('=') && formula.length >= 2 && formula.length <= sheetLimits.formulaChars));
}

function validEdit({ row, column, ...content }: SheetEdit) {
  return Number.isInteger(row) && row >= 0 && row < sheetLimits.rows
    && Number.isInteger(column) && column >= 0 && column < sheetLimits.columns && validContent(content);
}

function editSize({ value, formula }: SheetEdit) {
  return (typeof value === 'string' ? Buffer.byteLength(value) : 8) + Buffer.byteLength(formula ?? '');
}

function checkEdits({ edits }: { edits: SheetEdit[] }) {
  if (edits.length > sheetLimits.cells || !edits.every((edit) => validEdit(edit))) {
    throw new Error('The spreadsheet edits exceed the allowed bounds.');
  }
  if (edits.reduce((bytes, edit) => bytes + editSize(edit), 0) > sheetLimits.bytes) {
    throw new Error('The spreadsheet edits exceed the file size limit.');
  }
}

export function createNodeSheetCodec(_input: Record<string, never>): SheetCodec {
  return {
    open: async (input) => {
      checkBytes(input);
      if (input.format === 'csv') return [readCsv(input)];
      return unpackWorksheets(await runXlsx({ operation: 'open', input: { bytes: xlsxBytes(input.bytes) } }), setImmediate);
    },
    openWithGrid: async (input) => {
      checkBytes(input);
      if (input.format === 'csv') return { worksheets: [readCsv(input)] };
      const { worksheets, grid } = await runXlsx({ operation: 'openWithGrid', input: { bytes: xlsxBytes(input.bytes) } });
      return { worksheets: await unpackWorksheets(worksheets, setImmediate), grid };
    },
    grid: async (input) => {
      checkBytes(input);
      if (input.format === 'xlsx') {
        return runXlsx({ operation: 'grid', input: { bytes: xlsxBytes(input.bytes), worksheets: packWorksheets(input.worksheets) } });
      }
      return undefined;
    },
    save: async (input) => {
      checkBytes(input);
      checkEdits(input);
      if (!input.edits.length) return input.bytes;
      const bytes = input.format === 'csv' ? saveCsv(input) : await runXlsx({
        operation: 'save', input: { bytes: xlsxBytes(input.bytes), edits: input.edits },
      });
      checkBytes({ bytes });
      return bytes;
    },
    result: encodeResult,
  };
}

export type { FWorksheet as NativeWorksheet } from '@univerjs/sheets/facade';
export { calculateWorkbook, withSheetEngine } from './calculate.js';
export { exportCsv } from './csv.js';

export { shareStyles } from './shared-styles.js';
export { captureWorkbook, restoreWorkbook } from './workbook.js';
