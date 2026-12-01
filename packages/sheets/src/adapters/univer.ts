import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import { createUniver, LocaleType, mergeLocales, type IWorksheetData } from '@univerjs/presets';
import { idFor, initialWorkbook, readGridCell } from './workbook.js';
import { sheetLimits } from '../limits.js';
import type { SheetCell, SheetDocument, SheetEdit, Worksheet } from '../ports.js';
import '@univerjs/preset-sheets-core/lib/index.css';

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

export function mountSheetGrid({ container, name, document, onChange }: { container: HTMLElement; name: string; document: SheetDocument; onChange?: () => void }) {
  const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: mergeLocales(enUS) },
    presets: [UniverSheetsCorePreset({ container, header: false, toolbar: false, contextMenu: false, footer: false,
      sheets: { enableFillHandle: false }, formula: { functionScreenTips: false } })],
  });
  try {
    const workbook = univerAPI.createWorkbook(initialWorkbook({ name, worksheets: document.worksheets }));
    const changes = onChange && univerAPI.addEvent(univerAPI.Event.SheetValueChanged, onChange);
    return {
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
      dispose: (_input: Record<string, never>) => { changes?.dispose(); univer.dispose(); },
    };
  } catch (error) {
    univer.dispose();
    throw error;
  }
}
