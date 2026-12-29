import type { CellValue, Worksheet as ExcelSheet } from 'exceljs';
import { fromBufferPromise, type Entry, type ZipFile } from 'yauzl';
import { checkSheetSize, sheetLimits } from '../limits.js';
import { mergedCellMessage } from '../merge.js';
import { applyLayout, liftLayout, readLayout, seedGrid, type Layout } from './layout.js';
import type { SheetCell, SheetEdit, SheetValue } from '../ports.js';

async function validateEntrySize(zip: ZipFile, entry: Entry) {
  const stream = await zip.openReadStreamPromise(entry);
  // yauzl verifies that decompression matches the declared entry size.
  for await (const _chunk of stream) { /* Validate size without retaining the expanded data. */ }
}

async function checkArchive({ bytes }: { bytes: Uint8Array }) {
  const zip = await fromBufferPromise(Buffer.from(bytes), { lazyEntries: true, autoClose: false });
  try {
    if (zip.entryCount > 2_000) throw new Error('The workbook contains too many archive entries.');
    const names = new Set<string>();
    let expanded = 0;
    for await (const entry of zip.eachEntry()) {
      expanded += entry.uncompressedSize;
      if (expanded > sheetLimits.workbookBytes || names.has(entry.fileName)) {
        throw new Error('The workbook archive exceeds the expansion limit or contains duplicate entries.');
      }
      names.add(entry.fileName);
      if (!entry.fileName.endsWith('/')) await validateEntrySize(zip, entry);
    }
    if (!names.has('xl/workbook.xml')) throw new Error('Choose an unencrypted XLSX workbook.');
  } finally {
    zip.close();
  }
}

function scalar({ value }: { value: CellValue }): SheetValue {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return value.toJSON();
  if (!value) return null;
  if ('richText' in value) return value.richText.map(({ text }) => text).join('');
  if ('text' in value) return value.text;
  if ('error' in value) return value.error;
  return null;
}

function readSheet({ sheet }: { sheet: ExcelSheet }) {
  const rows = sheet.rowCount;
  checkSheetSize({ rows, columns: 0 });
  const columns = sheet.columnCount;
  checkSheetSize({ rows, columns });
  const cells: SheetCell[] = [];
  sheet.eachRow((line, rowNum) => line.eachCell((cell, colNum) => {
    if (cell.isMerged && cell.master !== cell) return;
    const expression = cell.formula;
    const value = scalar({ value: expression ? cell.result : cell.value });
    const formula = expression ? `=${expression}` : undefined;
    if (String(value ?? '').length > sheetLimits.cellChars || (formula?.length ?? 0) > sheetLimits.formulaChars) {
      throw new Error('A workbook cell or formula is too long.');
    }
    cells.push({ row: rowNum - 1, column: colNum - 1, value, formula });
  }));
  return { name: sheet.name, rows, columns, cells };
}

// CSV and workspace startup share the codec; only XLSX operations need ExcelJS.
async function newWorkbook() {
  const { default: exceljs } = await import('exceljs');
  return new exceljs.Workbook();
}

type Workbook = Awaited<ReturnType<typeof newWorkbook>>;

async function workbookFrom({ bytes }: { bytes: Uint8Array }) {
  if (bytes.byteLength > sheetLimits.bytes) throw new Error('Open a spreadsheet up to 12 MB.');
  await checkArchive({ bytes });
  const workbook = await newWorkbook();
  await workbook.xlsx.load(new Uint8Array(bytes).buffer);
  if (!workbook.worksheets.length || workbook.worksheets.length > sheetLimits.sheets) {
    throw new Error(`Open a workbook with 1 to ${sheetLimits.sheets} worksheets.`);
  }
  return workbook;
}

function readSheets({ workbook }: { workbook: Workbook }) {
  const sheets = workbook.worksheets.map((sheet) => readSheet({ sheet }));
  if (sheets.reduce((total, { rows, columns }) => total + rows * columns, 0) > sheetLimits.cells) {
    throw new Error('The workbook exceeds the total cell limit.');
  }
  return sheets;
}

export async function readXlsx({ bytes }: { bytes: Uint8Array }) {
  return readSheets({ workbook: await workbookFrom({ bytes }) });
}

export async function readXlsxGrid({ bytes, worksheets }: { bytes: Uint8Array; worksheets: ReturnType<typeof readSheets> }) {
  const workbook = await workbookFrom({ bytes });
  readSheets({ workbook });
  return seedGrid(workbook, worksheets);
}

export async function readXlsxWithGrid({ bytes }: { bytes: Uint8Array }) {
  const workbook = await workbookFrom({ bytes });
  const worksheets = readSheets({ workbook });
  return { worksheets, grid: seedGrid(workbook, worksheets) };
}

function formulaForCopy({ value, formula }: { value: CellValue; formula: string }) {
  // ExcelJS exposes array metadata at runtime without declaring it on the formula value type.
  if (value && typeof value === 'object' && 'shareType' in value && value.shareType === 'array' && 'ref' in value) {
    return { formula, shareType: 'array', ref: value.ref };
  }
  return { formula };
}

function clearFormulaCaches({ workbook }: { workbook: Workbook }) {
  for (const sheet of workbook.worksheets) {
    // Resolve shared formulas before an edit can replace their master cell.
    const formulas: Array<{ row: number; col: number; value: ReturnType<typeof formulaForCopy> }> = [];
    sheet.eachRow((line, row) => line.eachCell((cell, col) => {
      if (cell.formula) formulas.push({ row, col, value: formulaForCopy({ value: cell.value, formula: cell.formula }) });
    }));
    for (const { row, col, value } of formulas) sheet.getCell(row, col).value = value;
  }
  workbook.calcProperties.fullCalcOnLoad = true;
}

function applyEdits({ workbook, edits }: { workbook: Workbook; edits: SheetEdit[] }) {
  for (const { sheet, row, column, value, formula } of edits) {
    const target = workbook.getWorksheet(sheet);
    if (!target) throw new Error('The edited worksheet no longer exists.');
    const cell = target.getCell(row + 1, column + 1);
    if (cell.isMerged && cell.master !== cell) throw new Error(mergedCellMessage);
    cell.value = formula ? { formula: formula.slice(1) } : value;
  }
}

export async function saveXlsx({ bytes, edits }: { bytes: Uint8Array; edits: SheetEdit[] }) {
  const workbook = await workbookFrom({ bytes });
  readSheets({ workbook });
  clearFormulaCaches({ workbook });
  applyEdits({ workbook, edits });
  readSheets({ workbook });
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

export async function exportXlsx(sheets: ReturnType<typeof readSheets>, original?: Uint8Array, grid?: string) {
  if (sheets.length > sheetLimits.sheets) throw new Error(`Export a workbook with up to ${sheetLimits.sheets} worksheets.`);
  const workbook = original ? await workbookFrom({ bytes: original }) : await newWorkbook();
  if (original) readSheets({ workbook });
  const names = new Set(sheets.map(({ name }) => name));
  for (const existing of workbook.worksheets) if (!names.has(existing.name)) workbook.removeWorksheet(existing.id);
  const layout = readLayout(grid);
  for (const sheet of sheets) putWorksheet(workbook, sheet, layout);
  readSheets({ workbook });
  workbook.calcProperties.fullCalcOnLoad = true;
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  if (bytes.length > sheetLimits.bytes) throw new Error('The XLSX export exceeds the file size limit.');
  return bytes;
}

function putWorksheet(workbook: Workbook, sheet: ReturnType<typeof readSheet>, layout: Layout) {
  const target = workbook.getWorksheet(sheet.name) ?? workbook.addWorksheet(sheet.name);
  const origins = liftLayout(target, layout);
  const next = new Map(sheet.cells.map((cell) => [cell.row * sheetLimits.columns + cell.column, cell]));
  for (const previous of readSheet({ sheet: target }).cells) {
    if (!next.has(previous.row * sheetLimits.columns + previous.column)) target.getCell(previous.row + 1, previous.column + 1).value = null;
  }
  for (const source of sheet.cells) putCell(target, source);
  applyLayout(target, sheet.cells, layout, origins);
}

function putCell(target: ExcelSheet, { row, column, value, formula }: SheetCell) {
  const cell = target.getCell(row + 1, column + 1);
  if (cell.isMerged && cell.master !== cell) throw new Error(mergedCellMessage);
  if (formula) {
    const result = value === null ? undefined : value;
    cell.value = { ...formulaForCopy({ value: cell.value, formula: formula.slice(1) }), result };
  } else if (cell.formula || scalar({ value: cell.value }) !== value) cell.value = value;
}
function workbookCellBytes(value: SheetValue | Date) {
  if (typeof value === 'string' && value.length > sheetLimits.cellChars) throw new Error('A workbook cell is too long.');
  return typeof value === 'string' ? Buffer.byteLength(value) : 16;
}

function validateSheetRows(columns: string[], rows: (SheetValue | Date)[][]) {
  checkSheetSize({ rows: rows.length + 1, columns: columns.length });
  let size = 0;
  for (const row of [columns, ...rows]) {
    if (row.length !== columns.length) throw new Error('Every row must match the column count.');
    for (const value of row) {
      size += workbookCellBytes(value);
    }
  }
  if (size > sheetLimits.bytes) throw new Error('The rows exceed the workbook size limit.');
}

export async function writeSheetRows({ columns, rows }: {
  columns: string[]; rows: (SheetValue | Date)[][];
}) {
  validateSheetRows(columns, rows);
  const workbook = await newWorkbook();
  const sheet = workbook.addWorksheet('Extracted data');
  sheet.addRow(columns);
  for (const values of rows) {
    const row = sheet.addRow(values);
    row.eachCell((cell) => { if (cell.value instanceof Date) cell.numFmt = 'yyyy-mm-dd'; });
  }
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  if (bytes.byteLength > sheetLimits.bytes) throw new Error('The workbook exceeds the file size limit.');
  return bytes;
}
