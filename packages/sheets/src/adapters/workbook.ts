import { CellValueType, type ICellData, type IWorkbookData, type IWorksheetData } from '@univerjs/core';
import { sheetLimits } from '../limits.js';
import type { SheetCell, Worksheet } from '../ports.js';

export function idFor({ index }: { index: number }) { return `sheet-${index}`; }

export function toGridCell({ formula, value }: SheetCell): ICellData {
  if (formula) return { f: formula, v: value };
  if (typeof value === 'string') return { v: value, t: CellValueType.FORCE_STRING };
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
