import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import esES from '@univerjs/preset-sheets-core/locales/es-ES';
import { CellValueType, createUniver, LocaleType, mergeLocales, type ICellData, type IWorkbookData, type IWorksheetData } from '@univerjs/presets';
import { sheetLimits } from '../limits.js';
import type { SheetCell, SheetDocument, SheetEdit, Worksheet } from '../ports.js';
import '@univerjs/preset-sheets-core/lib/index.css';

function idFor({ index }: { index: number }) { return `sheet-${index}`; }

function toGridCell({ formula, value }: SheetCell): ICellData {
  if (formula) return { f: formula, v: value };
  if (typeof value === 'string') return { v: value, t: CellValueType.FORCE_STRING };
  return { v: value };
}

function gridSheet({ id, sheet }: { id: string; sheet: Worksheet }): Partial<IWorksheetData> {
  const cellData: IWorksheetData['cellData'] = {};
  for (const cell of sheet.cells) (cellData[cell.row] ??= {})[cell.column] = toGridCell(cell);
  return {
    id, name: sheet.name, cellData,
    rowCount: Math.min(sheetLimits.rows, Math.max(60, sheet.rows + 20)),
    columnCount: Math.min(sheetLimits.columns, Math.max(26, sheet.columns + 6)),
  };
}

function initialWorkbook({ name, worksheets }: { name: string; worksheets: Worksheet[] }): Partial<IWorkbookData> {
  const sheetOrder = worksheets.map((_sheet, index) => idFor({ index }));
  const sheets = Object.fromEntries(worksheets.map((sheet, index) => {
    const id = idFor({ index });
    return [id, gridSheet({ id, sheet })];
  }));
  return { name, sheets, sheetOrder };
}

function readGridCell({ row, column, cell }: { row: number; column: number; cell: ICellData }): SheetCell {
  const value = cell.p?.body?.dataStream?.replace(/\r\n$/u, '') ?? cell.v ?? null;
  return { row, column, value: cell.t === CellValueType.BOOLEAN ? value === true || value === 1 : value,
    formula: cell.f || undefined };
}

function cellKey({ row, column }: Pick<SheetCell, 'row' | 'column'>) { return row * sheetLimits.columns + column; }

function currentCells({ cellData = {} }: Pick<Partial<IWorksheetData>, 'cellData'>) {
  const cells = new Map<number, SheetCell>();
  for (const [r, columns] of Object.entries(cellData)) {
    for (const [c, cell] of Object.entries(columns)) {
      if (!cell) continue;
      const entry = readGridCell({ row: Number(r), column: Number(c), cell });
      if (entry.value !== null || entry.formula) cells.set(cellKey(entry), entry);
    }
  }
  return cells;
}

function changedCell({ before, after }: { before?: SheetCell; after: SheetCell }) {
  if (before?.formula || after.formula) return before?.formula !== after.formula;
  return (before?.value ?? null) !== after.value;
}

function collectEdits({ grid, sheet }: { grid: Partial<IWorksheetData>; sheet: Worksheet }) {
  if (grid.name !== sheet.name) throw new Error('Keep the original worksheet names when saving a copy.');
  const before = new Map(sheet.cells.map((cell) => [cellKey(cell), cell]));
  const after = currentCells(grid);
  const edits: SheetEdit[] = [];
  for (const [key, cell] of after) {
    if (changedCell({ before: before.get(key), after: cell })) edits.push({ ...cell, sheet: sheet.name });
  }
  for (const [key, cell] of before) {
    if (!after.has(key) && (cell.formula || cell.value !== null)) {
      edits.push({ sheet: sheet.name, row: cell.row, column: cell.column, value: null });
    }
  }
  return edits;
}

function gridLocale(locale: string) {
  return locale.split('-')[0] === 'es' ? LocaleType.ES_ES : LocaleType.EN_US;
}

export function mountSheetGrid({ container, name, document, locale = 'en' }: {
  container: HTMLElement; name: string; document: SheetDocument; locale?: string;
}) {
  const { univer, univerAPI } = createUniver({
    locale: gridLocale(locale), locales: { [LocaleType.EN_US]: mergeLocales(enUS), [LocaleType.ES_ES]: mergeLocales(esES) },
    presets: [UniverSheetsCorePreset({ container, header: false, toolbar: false, contextMenu: false, footer: false,
      sheets: { enableFillHandle: false }, formula: { functionScreenTips: false } })],
  });
  try {
    const workbook = univerAPI.createWorkbook(initialWorkbook({ name, worksheets: document.worksheets }));
    return {
      setLocale: (next: string) => univer.setLocale(gridLocale(next)),
      choose: ({ index }: { index: number }) => { workbook.setActiveSheet(idFor({ index })); },
      edits: async (_input: Record<string, never>) => {
        if (workbook.isCellEditing() && !await workbook.endEditingAsync(true)) throw new Error('Finish the active cell edit to save.');
        const snapshot = workbook.save();
        return document.worksheets.flatMap((sheet, index) => {
          const grid = snapshot.sheets[idFor({ index })];
          if (!grid) throw new Error('Restore the original worksheets before saving a copy.');
          return collectEdits({ grid, sheet });
        });
      },
      dispose: (_input: Record<string, never>) => univer.dispose(),
    };
  } catch (error) {
    univer.dispose();
    throw error;
  }
}
