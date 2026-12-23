import { sheetLimits } from '../limits.js';
import type { SheetCodec, SheetEdit } from '../ports.js';
import { encodeResult, readCsv, saveCsv } from './csv.js';
import { readXlsx, readXlsxGrid, saveXlsx } from './xlsx.js';

export { writeSheetRows } from './xlsx.js';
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
      return readXlsx(input);
    },
    grid: async (input) => {
      checkBytes(input);
      return input.format === 'xlsx' ? readXlsxGrid(input) : undefined;
    },
    save: async (input) => {
      checkBytes(input);
      checkEdits(input);
      if (!input.edits.length) return input.bytes;
      const bytes = input.format === 'csv' ? saveCsv(input) : await saveXlsx(input);
      checkBytes({ bytes });
      return bytes;
    },
    result: encodeResult,
  };
}

export { AddWorksheetMergeCommand } from '@univerjs/sheets';
export type { FWorksheet as NativeWorksheet } from '@univerjs/sheets/facade';
export { calculateWorkbook, withSheetEngine } from './calculate.js';
export { exportCsv } from './csv.js';
export { exportXlsx } from './xlsx.js';

export { shareStyles } from './shared-styles.js';
export { applyNumberFormat, captureWorkbook, restoreWorkbook } from './workbook.js';
