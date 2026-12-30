import type { SheetValue, Worksheet } from '@difm/sheets';
import { viewFailureCopy } from '../../core/errors.ts';
import type { ChartLibrary, ChartSources } from './ports.ts';
import { circularChart, validSlices, viewChart, type CatalogProps } from '@difm/contracts';

export type Chart = CatalogProps<'Chart'>;
export type DataSource = 'paste' | 'sheet' | 'collection';
type Range = { left: number; top: number; right: number; bottom: number };
type Table = SheetValue[][];
export const str = (data: FormData, name: string) => String(data.get(name) ?? '').trim();

export async function findSpreadsheets(library: ChartLibrary, filter: { tag?: string; query?: string }) {
  const matches = [];
  const limit = 60;
  let offset = 0;
  while (true) {
    const { items, more } = await library({ ...filter, limit, offset });
    matches.push(...items.filter(({ name }) => /\.(csv|xlsx)$/iu.test(name)));
    if (!more || matches.length >= limit) return matches.slice(0, limit);
    offset += limit;
  }
}

async function pasteTable(text: string): Promise<Table> {
  const { CsvError, parse } = await import('csv-parse/browser/esm/sync');
  try {
    return parse(text, { bom: true, skip_empty_lines: true, trim: true,
      delimiter: text.split(/\r?\n/u, 1)[0]?.includes('\t') ? '\t' : ',' }) as string[][];
  } catch (error) {
    if (!(error instanceof CsvError)) throw error;
    throw new Error(viewFailureCopy.chartCsv, { cause: error });
  }
}

function columnIndex(column: string) {
  return Array.from(column.toUpperCase()).reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function readRange(value: string): Range {
  const cells = /^([a-z]{1,3})([1-9]\d{0,6}):([a-z]{1,3})([1-9]\d{0,6})$/iu.exec(value);
  if (!cells) throw new Error('Enter a range such as A1:B20.');
  const [, a, first, b, last] = cells;
  const range = { left: columnIndex(a!), top: Number(first) - 1, right: columnIndex(b!), bottom: Number(last) - 1 };
  const columns = range.right - range.left + 1;
  const rows = range.bottom - range.top + 1;
  if (columns < 2 || columns > 3 || rows < 1 || rows > 101) throw new Error('Select two or three columns and at most 101 rows.');
  return range;
}

function worksheetRows(sheet: Worksheet | undefined, { left, top, right, bottom }: Range): Table {
  if (!sheet) throw new Error('The worksheet is unavailable.');
  const rows = Array.from({ length: bottom - top + 1 }, () => Array<SheetValue>(right - left + 1).fill(null));
  for (const { row, column, value } of sheet.cells) {
    if (row >= top && row <= bottom && column >= left && column <= right) rows[row - top]![column - left] = value;
  }
  return rows;
}

const rowEmpty = (row: SheetValue[]) => row.every((value) => value === null || String(value).trim() === '');
const firstRows = (tables: Table[]) => tables.flatMap((table) => table.filter((row) => !rowEmpty(row)));

function combine(tables: Table[], headers: boolean): Table {
  if (!headers) return firstRows(tables);
  const [first, ...rest] = tables;
  const header = first?.[0]?.map((value) => String(value).trim());
  const sameHeader = (table: Table) => JSON.stringify(table[0]?.map((value) => String(value).trim())) === JSON.stringify(header);
  if (!header || !rest.every(sameHeader)) throw new Error('Collection sheets must have matching headers in the selected range.');
  return [header, ...firstRows(tables.map((table) => table.slice(1)))];
}

async function sourceRows({ source, data, bridge, headers }: {
  source: DataSource; data: FormData; bridge: ChartSources; headers: boolean;
}): Promise<Table> {
  if (source === 'paste') return pasteTable(str(data, 'paste'));
  const { sheets, library } = bridge;
  if (!sheets) throw new Error('Spreadsheets are unavailable.');
  const range = readRange(str(data, 'range'));
  const worksheet = str(data, 'worksheet');
  if (source === 'sheet') {
    const doc = await sheets.request({ type: 'open', id: str(data, 'file') });
    return worksheetRows(worksheet ? doc.worksheets.find(({ name }) => name === worksheet) : doc.worksheets[0], range);
  }
  const files = await findSpreadsheets(library, { tag: str(data, 'collection') });
  if (!files.length) throw new Error('No spreadsheets use this Library tag.');
  if (files.length > 20) throw new Error('Use a tag that matches at most 20 spreadsheets.');
  const tables = [];
  for (const { id } of files) {
    const doc = await sheets.request({ type: 'open', id });
    tables.push(worksheetRows(doc.worksheets[0], range));
  }
  return combine(tables, headers);
}

/** A blank cell is a gap in the chart; text that is not a number is a mistake (NaN). */
function numeric(value: SheetValue | undefined) {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(value.trim())) return Number(value);
  return NaN;
}

function valuesForChart(data: Table, hasComparison: boolean) {
  const rows = data.map(([name, value, comparison]) => ({
    name: String(name ?? '').trim(), value: numeric(value), ...(hasComparison ? { comparison: numeric(comparison) } : {}),
  }));
  const wrong = (value: number | null | undefined) => typeof value === 'number' && !Number.isFinite(value);
  if (rows.some(({ name, value, comparison }) => !name || wrong(value) || wrong(comparison)) || rows.every(({ value }) => value === null)) {
    throw new Error('Give each row a label and a number in every value column.');
  }
  return rows;
}

function columnTitles(header: SheetValue[], hasComparison: boolean) {
  const [, main, compare] = header;
  const comparison = String(compare ?? '').trim() || 'Comparison';
  return { series: String(main ?? '').trim(), comparisonSeries: hasComparison ? comparison : undefined };
}

function chartRows(table: Table, withHeaders: boolean) {
  const [first, ...rest] = table.filter((row) => !rowEmpty(row));
  if (!first) throw new Error('Add data to preview a chart.');
  const data = withHeaders ? rest : [first, ...rest];
  if (!data.length || data.length > 100) throw new Error('A chart needs between 1 and 100 data rows.');
  if (![2, 3].includes(first.length) || data.some((row) => row.length !== first.length)) {
    throw new Error('Use one label column and one or two numeric columns.');
  }
  const hasComparison = first.length === 3;
  const rows = valuesForChart(data, hasComparison);
  return { rows, ...columnTitles(withHeaders ? first : [], hasComparison) };
}

export async function chartFromForm(source: DataSource, data: FormData, bridge: ChartSources): Promise<Chart> {
  const headers = data.has('headers');
  const chart = chartRows(await sourceRows({ source, data, bridge, headers }), headers);
  const result = viewChart.safeParse({ ...chart, title: str(data, 'title'), style: str(data, 'style'),
    series: chart.series || undefined });
  if (!result.success) throw new Error('Use a title and column labels of at most 120 characters.');
  const { style, rows, comparisonSeries } = result.data;
  if (circularChart(style) && comparisonSeries) throw new Error('Use one numeric column for a pie or donut chart.');
  if (circularChart(style) && !validSlices(rows)) throw new Error('Pie and donut charts need nonnegative values and a finite, positive total.');
  return result.data;
}
