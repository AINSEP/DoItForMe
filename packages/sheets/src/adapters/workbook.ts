import { CellValueType, type ICellData, type IWorkbookData, type IWorksheetData } from '@univerjs/core';
import { checkSheetSize, sheetLimits } from '../limits.js';
import type { SheetCell, SheetDocument, SheetValue, Worksheet } from '../ports.js';
import { shareStyles } from './shared-styles.js';

// Keep per-cell objects out of the worker messages. Grid snapshots already travel as one string.
export type PackedWorksheet = Omit<Worksheet, 'cells'> & {
  coordinates: Float64Array;
  values: SheetValue[];
  formulas: Record<number, string>;
};

export function packWorksheets(worksheets: Worksheet[]): PackedWorksheet[] {
  return worksheets.map(({ cells, ...sheet }) => {
    const coordinates = new Float64Array(cells.length * 2);
    const values: SheetValue[] = [];
    const formulas: Record<number, string> = {};
    for (const [index, cell] of cells.entries()) {
      coordinates[index * 2] = cell.row;
      coordinates[index * 2 + 1] = cell.column;
      values.push(cell.value);
      if (cell.formula !== undefined) formulas[index] = cell.formula;
    }
    return { ...sheet, coordinates, values, formulas };
  });
}

export async function unpackWorksheets(worksheets: PackedWorksheet[], yieldToHost?: () => Promise<void>): Promise<Worksheet[]> {
  const result: Worksheet[] = [];
  let batch = 0;
  for (const { coordinates, values, formulas, ...sheet } of worksheets) {
    const cells: SheetCell[] = [];
    for (let index = 0; index < values.length; index++) {
      // Rebuilding a large worker reply can otherwise block the host even after parsing finishes.
      if (yieldToHost && batch === 8192) {
        await yieldToHost();
        batch = 0;
      }
      cells.push({ row: coordinates[index * 2]!, column: coordinates[index * 2 + 1]!,
        value: values[index]!, formula: formulas[index] });
      batch++;
    }
    result.push({ ...sheet, cells });
  }
  return result;
}

export function idFor({ index }: { index: number }) { return `sheet-${index}`; }

export function toGridCell({ formula, value }: SheetCell): ICellData {
  if (formula) return { f: formula, v: value };
  // Univer prefixes FORCE_STRING with an apostrophe in the formula bar and cell editor, so plain text is STRING.
  // Text starting with "=" keeps it: without the marker, opening the editor and pressing Enter makes it a formula.
  if (typeof value === 'string') return { v: value, t: value.startsWith('=') ? CellValueType.FORCE_STRING : CellValueType.STRING };
  if (typeof value === 'boolean') return { v: value ? 1 : 0, t: CellValueType.BOOLEAN };
  return { v: value };
}

function gridSheet(id: string, sheet: Worksheet): Partial<IWorksheetData> {
  const cellData: IWorksheetData['cellData'] = {};
  for (const cell of sheet.cells) (cellData[cell.row] ??= {})[cell.column] = toGridCell(cell);
  return {
    id, name: sheet.name, cellData,
    rowCount: Math.min(sheetLimits.rows, Math.max(60, sheet.rows + 20)),
    columnCount: Math.min(sheetLimits.columns, Math.max(26, sheet.columns + 6)),
  };
}

export function initialWorkbook({ name, worksheets }: { name: string; worksheets: Worksheet[] }): Partial<IWorkbookData> {
  const sheetOrder = worksheets.map((_sheet, index) => idFor({ index }));
  const sheets = Object.fromEntries(worksheets.map((sheet, index) => {
    const id = idFor({ index });
    return [id, gridSheet(id, sheet)];
  }));
  return { name, sheets, sheetOrder };
}

export function readGridCell({ row, column, cell }: { row: number; column: number; cell: ICellData }): SheetCell {
  const value = cell.p?.body?.dataStream?.replace(/\r\n$/u, '') ?? cell.v ?? null;
  return { row, column, value: cell.t === CellValueType.BOOLEAN ? value === true || value === 1 : value,
    formula: cell.f || undefined };
}

function workbookGrid(grid?: string): Partial<IWorkbookData> {
  return grid ? JSON.parse(grid) as Partial<IWorkbookData> : {};
}

function worksheetId(name: string, index: number, previous: Partial<IWorkbookData>) {
  const found = previous.sheetOrder?.find((id) => previous.sheets?.[id]?.name === name);
  return found ?? `difm-sheet-${index}-${encodeURIComponent(name)}`;
}

function cellStyles(base: Partial<IWorksheetData>) {
  const data: IWorksheetData['cellData'] = {};
  for (const [row, cells] of Object.entries(base.cellData ?? {})) {
    for (const [column, cell] of Object.entries(cells as Record<string, ICellData | undefined>)) {
      if (!cell) continue;
      const { f: _formula, v: _value, t: _type, p: _rich, si: _sharedFormula, ...style } = cell;
      if (Object.keys(style).length) (data[Number(row)] ??= {})[Number(column)] = style;
    }
  }
  return data;
}

function currentCell(existing: ICellData | undefined, entry: SheetCell) {
  if (!existing) return toGridCell(entry);
  const original = readGridCell({ ...entry, cell: existing });
  if (original.formula !== entry.formula || original.value !== entry.value) return toGridCell(entry);
  // Grids saved earlier force every string, which would still show the apostrophe.
  return existing.t === CellValueType.FORCE_STRING ? { ...existing, t: toGridCell(entry).t } : existing;
}

function mergeGridSheet(base: Partial<IWorksheetData> | undefined, id: string, tab: Worksheet) {
  const clean = gridSheet(id, tab);
  if (!base) return clean;
  return { ...base, ...clean, ...worksheetDimensions(base, clean), cellData: mergedCells(base, tab) };
}

function worksheetDimensions(base: Partial<IWorksheetData>, clean: Partial<IWorksheetData>) {
  return { rowCount: Math.max(base.rowCount ?? 0, clean.rowCount ?? 0),
    columnCount: Math.max(base.columnCount ?? 0, clean.columnCount ?? 0) };
}

function mergedCells(base: Partial<IWorksheetData>, tab: Worksheet) {
  const data = cellStyles(base);
  for (const entry of tab.cells) {
    const row = data[entry.row] ??= {};
    row[entry.column] = { ...row[entry.column], ...currentCell(base.cellData?.[entry.row]?.[entry.column], entry) };
  }
  return data;
}

export function restoreWorkbook(document: SheetDocument, name: string): Partial<IWorkbookData> {
  if (!document.grid) return initialWorkbook({ name, worksheets: document.worksheets });
  const previous = workbookGrid(document.grid);
  const order = document.worksheets.map(({ name }, index) => worksheetId(name, index, previous));
  const sheets = Object.fromEntries(document.worksheets.map((tab, index) => {
    const id = order[index]!;
    return [id, mergeGridSheet(previous.sheets?.[id], id, tab)];
  }));
  const { id: _id, ...rest } = previous;
  return { ...rest, name, sheetOrder: order, sheets };
}

function projectedWorksheet(source: Partial<IWorksheetData>): Worksheet {
  const name = source.name;
  if (typeof name !== 'string' || !name.trim() || name.length > 31) throw new Error('Enter a worksheet name up to 31 characters.');
  const cells = projectCells(source);
  const rows = cells.reduce((max, cell) => Math.max(max, cell.row + 1), 0);
  const columns = cells.reduce((max, cell) => Math.max(max, cell.column + 1), 0);
  checkSheetSize({ rows, columns });
  return { name, cells, rows, columns };
}

function projectCells({ cellData }: Partial<IWorksheetData>) {
  const cells: SheetCell[] = [];
  for (const [row, columns] of Object.entries(cellData ?? {})) {
    for (const [column, cell] of Object.entries(columns)) {
      if (!cell) continue;
      const entry = readGridCell({ row: Number(row), column: Number(column), cell });
      validateCell(entry);
      if (entry.value !== null || entry.formula) cells.push(entry);
    }
  }
  return cells;
}

function gridCoordinate(index: number, limit: number) {
  return Number.isInteger(index) && index >= 0 && index < limit;
}

function validateCell({ row, column, value, formula }: SheetCell) {
  if (!gridCoordinate(row, sheetLimits.rows) || !gridCoordinate(column, sheetLimits.columns)) {
    throw new Error('This cell exceeds the workbook bounds.');
  }
  if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) throw new Error('This cell has an unsupported value.');
  if (String(value ?? '').length > sheetLimits.cellChars || (formula?.length ?? 0) > sheetLimits.formulaChars) throw new Error('This cell exceeds the text limit.');
}

export function captureWorkbook(grid: string, format: SheetDocument['format']): SheetDocument {
  const { sheetOrder, sheets } = workbookGrid(grid);
  if (!Array.isArray(sheetOrder) || !sheetOrder.length || sheetOrder.length > sheetLimits.sheets || !sheets) throw new Error('Use 1 to 20 worksheets.');
  const worksheets = sheetOrder.map((id) => {
    if (typeof id !== 'string' || !Object.hasOwn(sheets, id) || !sheets[id]) throw new Error('This workbook contains an invalid sheet.');
    return projectedWorksheet(sheets[id]!);
  });
  if (new Set(worksheets.map(({ name }) => name.toLowerCase())).size !== worksheets.length) throw new Error('Use unique names for worksheet tabs.');
  return { format, grid, worksheets };
}
