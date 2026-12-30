import type { Worksheet } from '@difm/sheets';

type Entry = string | number | boolean | null | { formula: string };

const keyText = (value: unknown) => value === null || value === undefined || typeof value === 'object' ? '' : String(value).trim();

function existingKeys(cells: Worksheet['cells'], columns: number[]) {
  const rows = new Map<number, Map<number, string>>();
  for (const { row, column, value } of cells) {
    let found = rows.get(row);
    if (!found) rows.set(row, found = new Map());
    found.set(column, keyText(value));
  }
  return new Set([...rows.values()].map((row) => JSON.stringify(columns.map((column) => row.get(column) ?? ''))));
}

/**
 * Splits rows into those to append and those already present, by the exact text of the key columns together.
 * A row repeated inside the batch counts as present, so sending the same batch again adds nothing.
 * Returns the reason as text when a row has no usable key.
 */
export function newRows(tab: Pick<Worksheet, 'cells'>, values: Entry[][], keyColumns?: number[]) {
  if (!keyColumns) return { fresh: values, skippedRows: [] as number[] };
  const columns = keyColumns.map((column) => column - 1);
  const seen = existingKeys(tab.cells, columns);
  const fresh: Entry[][] = [];
  const skippedRows: number[] = [];
  for (const [index, row] of values.entries()) {
    const parts = columns.map((column) => keyText(row[column]));
    if (parts.includes('')) return `Row ${index + 1} has no plain value in key column ${keyColumns[parts.indexOf('')]}.`;
    const key = JSON.stringify(parts);
    if (seen.has(key)) skippedRows.push(index + 1);
    else fresh.push(row);
    seen.add(key);
  }
  return { fresh, skippedRows };
}
