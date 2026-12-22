import type { Worksheet } from '@difm/sheets';

type Entry = string | number | boolean | null | { formula: string };

const keyText = (value: unknown) => value === null || value === undefined || typeof value === 'object' ? '' : String(value).trim();

/**
 * Splits rows into those to append and those already present, by the exact text of one key column.
 * A row repeated inside the batch counts as present, so sending the same batch again adds nothing.
 * Returns the reason as text when a row has no usable key.
 */
export function newRows(tab: Pick<Worksheet, 'cells'>, values: Entry[][], keyColumn?: number) {
  if (keyColumn === undefined) return { fresh: values, skippedRows: [] as number[] };
  const column = keyColumn - 1;
  const seen = new Set(tab.cells.filter((cell) => cell.column === column).map((cell) => keyText(cell.value)));
  const fresh: Entry[][] = [];
  const skippedRows: number[] = [];
  for (const [index, row] of values.entries()) {
    const key = keyText(row[column]);
    if (!key) return `Row ${index + 1} has no plain value in key column ${keyColumn}.`;
    if (seen.has(key)) skippedRows.push(index + 1);
    else fresh.push(row);
    seen.add(key);
  }
  return { fresh, skippedRows };
}
