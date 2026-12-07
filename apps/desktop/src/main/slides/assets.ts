import { createImageThumbnail } from '../composition/bridges/library-io.ts';
import { sheetFormat } from '@difm/sheets';
import type { SheetValue, Worksheet } from '@difm/sheets';
import type { ChartData, ChartSource } from '../../contracts/slides.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import { libraryItem } from '../composition/bridges/library-files.ts';
import { visibleItem } from '@difm/library-media/tools';

function coordinate(value: string) {
  const match = /^([A-Z]+)(\d+)$/u.exec(value);
  if (!match) throw new Error('Enter a range such as A1:B8.');
  const column = [...match[1]!].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
  return { row: Number(match[2]) - 1, column: column - 1 };
}

type Coordinate = ReturnType<typeof coordinate>;
type Range = { start: Coordinate; end: Coordinate };
type Pair = [SheetValue, SheetValue];

function sheetRange(sheet: Worksheet, range: string): Range {
  const [first = '', last = ''] = range.split(':');
  const start = coordinate(first);
  const end = coordinate(last);
  if (end.column !== start.column + 1 || end.row < start.row || end.row - start.row + 1 > 24) {
    throw new Error('Choose two adjacent columns and up to 24 rows in ascending order.');
  }
  if (end.column >= sheet.columns || end.row >= sheet.rows) throw new Error('The range extends outside the worksheet.');
  return { start, end };
}

function readPairs(sheet: Worksheet, { start, end }: Range) {
  const rows = new Map<number, Pair>();
  for (const { row, column, value } of sheet.cells) {
    if (row < start.row || row > end.row || column < start.column || column > end.column) continue;
    const pair = rows.get(row) ?? [null, null];
    pair[column - start.column] = value;
    rows.set(row, pair);
  }
  return rows;
}

function chartPoint([label, raw]: Pair, row: number) {
  if (raw === null || raw === '') return;
  const value = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`The value on row ${row + 1} must be a number.`);
  return { label: String(label ?? '').trim().slice(0, 80) || `Row ${row + 1}`, value };
}

function pointsFrom(sheet: Worksheet, source: ChartSource): ChartData {
  const range = sheetRange(sheet, source.range);
  const { start, end } = range;
  const rows = readPairs(sheet, range);
  const points: ChartData['points'] = [];
  for (let row = start.row + Number(source.headers); row <= end.row; row++) {
    const pair = rows.get(row);
    const point = pair && chartPoint(pair, row);
    if (point) points.push(point);
  }
  if (!points.length) throw new Error('The range contains no numeric values.');
  const header = source.headers ? rows.get(start.row)?.[1] : null;
  return { series: String(header ?? '').trim().slice(0, 80) || 'Value', points };
}

export function bindSlideAssets({ library, files, sheets }: DesktopLibrary) {
  const thumbnail = createImageThumbnail({ width: 1600, height: 900, quality: 89 });
  return {
    chart: async (source: ChartSource) => {
      const { worksheets } = await sheets.open({ id: source.reference.slice(4) });
      const sheet = source.worksheet ? worksheets.find(({ name }) => name === source.worksheet) : worksheets[0];
      if (!sheet) throw new Error('The worksheet is unavailable.');
      return pointsFrom(sheet, source);
    },
    image: async (reference: string) => {
      const item = libraryItem({ library, id: reference.slice(4) });
      if (item.kind !== 'image') throw new Error('Choose an image from the Library.');
      const bytes = await thumbnail({ filePath: files.blobPath(item), mime: item.mime });
      if (!bytes) throw new Error('This Library image cannot be displayed.');
      return new Uint8Array(bytes);
    },
    authorize: (chatId: string, reference: string, kind: 'image' | 'chart', approved?: readonly string[]) => {
      const item = visibleItem({ library, reference, chatId, approved });
      if (kind === 'image' && item.kind === 'image') return;
      if (kind === 'chart' && sheetFormat(item)) return;
      throw new Error('Use an approved Library image or CSV/XLSX spreadsheet that matches the layout.');
    },
  };
}

export type SlideAssets = ReturnType<typeof bindSlideAssets>;
