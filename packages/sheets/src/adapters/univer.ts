import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import { CommandType, createUniver, LocaleType, mergeLocales, type IWorksheetData } from '@univerjs/presets';
import { idFor, readGridCell, restoreWorkbook } from './workbook.js';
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

type GridOptions = {
  container: HTMLElement; name: string; document: SheetDocument; onChange?: () => void;
  onEditing?: () => void; full?: boolean; dark?: boolean;
};

function nativeChanges(id: string, type?: CommandType) {
  return (type === undefined || type === CommandType.MUTATION) && /^(sheet|sheets|numfmt)\.mutation\./u.test(id)
    && !/(?:selection|active-sheet|set-worksheet-active|formula-calculation)/u.test(id);
}

export function mountSheetGrid({ container, name, document, onChange, onEditing, full = false, dark = false }: GridOptions) {
  const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: mergeLocales(enUS) }, darkMode: dark,
    presets: [UniverSheetsCorePreset({ container, header: full, toolbar: full, contextMenu: full, formulaBar: full,
      footer: full ? { sheetBar: true, statisticBar: true, menus: true, zoomSlider: true } : false,
      disableAutoFocus: true, sheets: { enableFillHandle: full }, formula: { functionScreenTips: full } })],
  });
  try {
    const workbook = univerAPI.createWorkbook(restoreWorkbook(document, name));
    const changes = full
      ? workbook.onCommandExecuted(({ id, type }) => { if (nativeChanges(id, type)) onChange?.(); })
      : onChange && univerAPI.addEvent(univerAPI.Event.SheetValueChanged, onChange);
    const started = onEditing && univerAPI.addEvent(univerAPI.Event.SheetEditStarted, onEditing);
    const ended = onEditing && univerAPI.addEvent(univerAPI.Event.SheetEditEnded, () => onChange?.());
    return {
      choose: ({ index }: { index: number }) => { workbook.setActiveSheet(idFor({ index })); },
      setDark: (value: boolean) => univerAPI.toggleDarkMode(value),
      activeSheet: () => workbook.getActiveSheet().getSheetName(),
      editing: () => workbook.isCellEditing(),
      capture: () => JSON.stringify(workbook.save()),
      edits: async (_input: Record<string, never>) => {
        if (workbook.isCellEditing() && !await workbook.endEditingAsync(true)) throw new Error('Finish the active cell edit to save.');
        const snapshot = workbook.save();
        return document.worksheets.flatMap((sheet, index) => {
          const grid = snapshot.sheets[idFor({ index })];
          if (!grid) throw new Error('Restore the original worksheets before saving a copy.');
          return collectEdits({ grid, sheet });
        });
      },
      dispose: (_input: Record<string, never>) => {
        changes?.dispose(); started?.dispose(); ended?.dispose(); univer.dispose();
      },
    };
  } catch (error) {
    univer.dispose();
    throw error;
  }
}
