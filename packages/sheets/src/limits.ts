export const sheetLimits = {
  bytes: 12 * 1024 * 1024,
  workbookBytes: 48 * 1024 * 1024,
  sheets: 20,
  rows: 50_000,
  columns: 256,
  cells: 200_000,
  cellChars: 32_767,
  formulaChars: 8_192,
  gridChars: 6_000_000,
  queryRows: 10_000,
  saveRows: 10_000,
  sqlChars: 8_000,
} as const;

export const workbookTooLargeMessage = 'This workbook is too large to save. Delete rows or columns you do not need, or split it into smaller files.';

/** Refuse, in plain words, a grid that is too large to store. */
export function checkGridSize(grid: string) {
  if (grid.length > sheetLimits.gridChars) throw new Error(workbookTooLargeMessage);
  return grid;
}

export function sheetFormat({ name, mime }: { name: string; mime: string }) {
  if (mime === 'text/csv' || (mime === 'text/plain' && /\.csv$/iu.test(name))) return 'csv';
  if (mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  return undefined;
}

export function checkSheetSize({ rows, columns }: { rows: number; columns: number }) {
  if (rows > sheetLimits.rows || columns > sheetLimits.columns || rows * columns > sheetLimits.cells) {
    throw new Error('This sheet exceeds the editor’s row, column, or cell limit.');
  }
}
