import type { ICellData, IWorkbookData } from '@univerjs/core';

// Set on a grid too large to carry the file's styles, so the editor can say so.
export const stylesOmitted = 'difmStylesOmitted';

/**
 * Store each repeated cell style once, in the workbook's own style table, and point cells at it. A style
 * written on every cell is most of a large grid, and pushes it past the size that can be saved.
 */
export function shareStyles(grid: Partial<IWorkbookData>): Partial<IWorkbookData> {
  const styles = { ...grid.styles };
  const ids = new Map(Object.entries(styles).map(([id, style]) => [JSON.stringify(style), id]));
  let next = 0;
  const share = (cell: ICellData) => {
    if (!cell?.s || typeof cell.s !== 'object') return cell;
    const key = JSON.stringify(cell.s);
    let id = ids.get(key);
    if (id === undefined) {
      do id = `d${++next}`; while (id in styles);
      ids.set(key, id);
      styles[id] = cell.s;
    }
    return { ...cell, s: id };
  };
  const rows = <T extends object>(values: T, change: (value: never) => unknown) =>
    Object.fromEntries(Object.entries(values).map(([key, value]) => [key, change(value as never)]));
  const sheets = rows(grid.sheets ?? {}, (sheet: NonNullable<IWorkbookData['sheets'][string]>) => !sheet.cellData ? sheet
    : { ...sheet, cellData: rows(sheet.cellData, (line: Record<number, ICellData>) => rows(line, share)) });
  return { ...grid, styles, sheets: sheets as IWorkbookData['sheets'] };
}
