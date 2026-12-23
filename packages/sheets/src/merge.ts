import type { SheetCell, SheetDocument } from './ports.js';

/** The words every writer uses for a value that a merge would hide. */
export const mergedCellMessage = 'Edit the top-left cell of a merged range.';

export type MergeRange = { startRow: number; endRow: number; startColumn: number; endColumn: number };
type Grid = { sheets?: Record<string, { name?: string; mergeData?: MergeRange[] }> };

function hides({ startRow, endRow, startColumn, endColumn }: MergeRange, { row, column }: SheetCell) {
  return row >= startRow && row <= endRow && column >= startColumn && column <= endColumn
    && (row !== startRow || column !== startColumn);
}

export function mergedRanges(grid?: string) {
  const tabs = grid ? Object.values((JSON.parse(grid) as Grid).sheets ?? {}) : [];
  return new Map(tabs.map((tab) => [tab.name, tab.mergeData ?? []]));
}

/** The cells that hold something under a merge, where nobody would see it. Empty cells hide nothing. */
export function hiddenCells(ranges: MergeRange[], cells: SheetCell[]) {
  return cells.filter((cell) => (cell.value !== null || cell.formula) && ranges.some((range) => hides(range, cell)));
}

/** The first row from `row` on where a block this size meets no merge. */
export function rowPastMerges(ranges: MergeRange[] | undefined, row: number, { rows, columns }: { rows: number; columns: number }) {
  return [...ranges ?? []].sort((a, b) => a.startRow - b.startRow).reduce((start, range) =>
    range.startRow < start + rows && range.endRow >= start && range.startColumn < columns ? range.endRow + 1 : start, row);
}

export function assertVisible(ranges: MergeRange[] | undefined, cells: SheetCell[]) {
  if (hiddenCells(ranges ?? [], cells).length) throw new Error(mergedCellMessage);
}

function hiddenContent({ grid, worksheets }: SheetDocument) {
  const ranges = mergedRanges(grid);
  return worksheets.flatMap(({ name, cells }) => hiddenCells(ranges.get(name) ?? [], cells))
    .map(({ value, formula }) => JSON.stringify(formula ?? value));
}

/** A grid saved from the screen may move what was already hidden, but may not hide anything more. */
export function assertNothingNewlyHidden(previous: SheetDocument, next: SheetDocument) {
  const before = hiddenContent(previous);
  for (const content of hiddenContent(next)) {
    const found = before.indexOf(content);
    if (found < 0) throw new Error(mergedCellMessage);
    before.splice(found, 1);
  }
}
