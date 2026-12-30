import { SetSelectionsOperation, type ISetSelectionsOperationParams } from '@univerjs/sheets';
import type { FWorkbook } from '@univerjs/sheets/facade';
import { DISABLE_AUTO_FOCUS_KEY, UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import esES from '@univerjs/preset-sheets-core/locales/es-ES';
import { stringify } from 'csv-stringify/browser/esm/sync';
import { CommandType, createUniver, DOCS_NORMAL_EDITOR_UNIT_ID_KEY, IContextService, LocaleType, mergeLocales, type IRange, type IWorksheetData } from '@univerjs/presets';
import { idFor, readGridCell, restoreWorkbook } from './workbook.js';
import { sheetLimits } from '../limits.js';
import { escapeFormulaText } from './csv-safe.js';
import { shareStyles, stylesOmitted } from './shared-styles.js';
import type { SheetCell, SheetDocument, SheetEdit, SheetValue, Worksheet } from '../ports.js';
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

/** One tab as it is on screen, so changes that cannot be saved can still be taken out. */
function tabCsv(tab: Partial<IWorksheetData>) {
  const cells = [...currentCells(tab).values()];
  const height = cells.reduce((rows, { row }) => Math.max(rows, row + 1), 0);
  const width = cells.reduce((columns, { column }) => Math.max(columns, column + 1), 0);
  const rows = Array.from({ length: height }, () => Array<SheetValue>(width).fill(null));
  for (const { row, column, value } of cells) rows[row]![column] = value;
  const text = stringify(escapeFormulaText(rows), { cast: { boolean: (value) => String(value) } });
  return { sheet: tab.name!, bytes: new TextEncoder().encode(text) };
}

type Selection = { sheet: string; range?: string };

type GridOptions = {
  container: HTMLElement; name: string; document: SheetDocument; onChange?: () => void;
  onEditing?: () => void; onSelection?: (selection: Selection) => void; initialSelection?: Selection; full?: boolean; dark?: boolean; locale?: string;
  /** A captured grid to show as it was, in place of the saved document. */
  restore?: string;
};

function nativeChanges(id: string, type?: CommandType) {
  return (type === undefined || type === CommandType.MUTATION) && /^(sheet|sheets|numfmt)\.mutation\./u.test(id)
    && !/(?:selection|active-sheet|set-worksheet-active|formula-calculation)/u.test(id);
}

function rangeName(range?: IRange) {
  if (!range) return undefined;
  const cell = (r: number, c: number) => {
    let name = '';
    for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
    return name + (r + 1);
  };
  const first = cell(range.startRow, range.startColumn);
  const last = cell(range.endRow, range.endColumn);
  return first === last ? first : first + ':' + last;
}

function restoreSelection(workbook: FWorkbook, selection?: Selection) {
  if (!selection) return;
  const tab = workbook.getSheetByName(selection.sheet);
  if (!tab) return;
  workbook.setActiveSheet(tab);
  if (selection.range) tab.getRange(selection.range).activate();
}

function bindSelectionChanges(univerAPI: ReturnType<typeof createUniver>['univerAPI'], workbook: FWorkbook, onSelection?: (selection: Selection) => void) {
  if (!onSelection) return;
  const moves = univerAPI.addEvent(univerAPI.Event.SelectionChanged, ({ worksheet, selections }) => {
    onSelection({ sheet: worksheet.getSheetName(), range: rangeName(selections.at(-1)) });
  });
  const commands = workbook.onCommandExecuted(({ id, params }) => {
    if (id !== SetSelectionsOperation.id) return;
    const data = params as ISetSelectionsOperationParams;
    const worksheet = workbook.getSheetBySheetId(data.subUnitId);
    const range = rangeName(data.selections.at(-1)?.range);
    if (worksheet && range) onSelection({ sheet: worksheet.getSheetName(), range });
  });
  return { dispose: () => { moves?.dispose(); commands.dispose(); } };
}

// Univer's auto-focus switch also gates typing: while it is off, a click followed by typing is dropped. It stays off
// until the user is in the grid, so mounting does not take focus. @jini-ai/office does this but does not export it.
function typeWhereClicked(container: HTMLElement, univer: ReturnType<typeof createUniver>['univer']) {
  const context = univer.__getInjector().get(IContextService);
  const entered = ({ target }: FocusEvent) => {
    if ((target as HTMLElement).id.endsWith(DOCS_NORMAL_EDITOR_UNIT_ID_KEY)) context.setContextValue(DISABLE_AUTO_FOCUS_KEY, false);
  };
  const left = ({ relatedTarget }: FocusEvent) => {
    if (relatedTarget && !container.contains(relatedTarget as Node)) context.setContextValue(DISABLE_AUTO_FOCUS_KEY, true);
  };
  container.addEventListener('focusin', entered);
  container.addEventListener('focusout', left);
  return { dispose: () => { container.removeEventListener('focusin', entered); container.removeEventListener('focusout', left); } };
}

function gridLocale(locale: string) {
  return locale.split('-')[0] === 'es' ? LocaleType.ES_ES : LocaleType.EN_US;
}

function gridData({ document, name, restore }: Pick<GridOptions, 'document' | 'name' | 'restore'>) {
  const data = restore ? JSON.parse(restore) as ReturnType<typeof restoreWorkbook> : restoreWorkbook(document, name);
  return { data, omitted: data.custom?.[stylesOmitted] === true };
}

export function mountSheetGrid({ container, name, document, onChange, onEditing, onSelection, initialSelection, restore, full = false, dark = false, locale = 'en' }: GridOptions) {
  const { univer, univerAPI } = createUniver({
    locale: gridLocale(locale), locales: { [LocaleType.EN_US]: mergeLocales(enUS), [LocaleType.ES_ES]: mergeLocales(esES) }, darkMode: dark,
    presets: [UniverSheetsCorePreset({ container, header: full, toolbar: full, ribbonType: 'simple', contextMenu: full, formulaBar: full,
      footer: full ? { sheetBar: true, statisticBar: true, menus: true, zoomSlider: true } : false,
      disableAutoFocus: true, sheets: { enableFillHandle: full }, formula: { functionScreenTips: full } })],
  });
  try {
    const { data, omitted } = gridData({ document, name, restore });
    const workbook = univerAPI.createWorkbook(data);
    restoreSelection(workbook, initialSelection);
    const changes = full
      ? workbook.onCommandExecuted(({ id, type }) => { if (nativeChanges(id, type)) onChange?.(); })
      : onChange && univerAPI.addEvent(univerAPI.Event.SheetValueChanged, onChange);
    const started = onEditing && univerAPI.addEvent(univerAPI.Event.SheetEditStarted, onEditing);
    const ended = onEditing && univerAPI.addEvent(univerAPI.Event.SheetEditEnded, () => onChange?.());
    const selection = () => {
      const active = workbook.getActiveSheet();
      return { sheet: active.getSheetName(), range: active.getSelection()?.getActiveRange()?.getA1Notation() };
    };
    const selected = bindSelectionChanges(univerAPI, workbook, onSelection);
    const typing = typeWhereClicked(container, univer);
    return {
      selection,
      setLocale: (next: string) => univer.setLocale(gridLocale(next)),
      choose: ({ index }: { index: number }) => { workbook.setActiveSheet(idFor({ index })); },
      setDark: (value: boolean) => univerAPI.toggleDarkMode(value),
      activeSheet: () => workbook.getActiveSheet().getSheetName(),
      editing: () => workbook.isCellEditing(),
      stylesOmitted: omitted,
      capture: () => JSON.stringify(shareStyles(workbook.save())),
      csv: () => tabCsv(workbook.save().sheets[workbook.getActiveSheet().getSheetId()]!),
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
        typing.dispose(); selected?.dispose(); changes?.dispose(); started?.dispose(); ended?.dispose(); univer.dispose();
      },
    };
  } catch (error) {
    univer.dispose();
    throw error;
  }
}
