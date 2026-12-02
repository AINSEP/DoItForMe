import { maxExtractColumns, maxExtractRows, type ExtractCell, type OcrPage, type OcrWord, type ScanColumn, type TableSchema } from '../../contracts/ocr.ts';
import { aliasKeys, bounds, cellOf, findLabel, labelKey, visualLines, type ScanLine } from './layout.ts';

type Anchor = { column: number; left: number; right: number };
type Layout = { columns: ScanColumn[]; anchors: Anchor[] };

function cellsBySpace(words: OcrWord[]) {
  const cells: OcrWord[][] = [];
  for (const word of words) {
    const last = cells.at(-1);
    const prior = last?.at(-1);
    const height = word.bottom - word.top;
    if (last && prior && word.left - prior.right <= Math.max(0.012, height * 1.2)) last.push(word);
    else cells.push([word]);
  }
  return cells;
}

function heading({ line, columns }: { line: ScanLine; columns: ScanColumn[] }) {
  const anchors: Anchor[] = [];
  for (const [column, spec] of columns.entries()) {
    const hit = findLabel({ words: line.words, aliases: aliasKeys(spec) });
    if (!hit) return;
    const { left, right } = bounds(hit.words);
    if (anchors.some((anchor) => left < anchor.right && right > anchor.left)) return;
    anchors.push({ column, left, right });
  }
  return { columns, anchors: anchors.sort((a, b) => a.left - b.left) };
}

function inferHeading({ line, next }: { line: ScanLine; next?: ScanLine }) {
  const groups = cellsBySpace(line.words);
  if (groups.length < 2 || groups.length > maxExtractColumns || !next) return;
  const names = groups.map((words) => words.map(({ text }) => text).join(' ').slice(0, 100));
  const keys = names.map(labelKey);
  if (new Set(keys).size !== names.length || keys.some((key) => !/\p{L}/u.test(key))) return;
  const layout: Layout = {
    columns: names.map((name) => ({ name, type: 'text' })),
    anchors: groups.map((words, column) => ({ ...bounds(words), column })),
  };
  if (readRow({ line: next, layout }).filter(({ raw }) => raw).length < 2) return;
  return layout;
}

function closestColumn({ word, anchors }: { word: OcrWord; anchors: Anchor[] }) {
  const center = (word.left + word.right) / 2;
  for (let index = 1; index < anchors.length; index++) {
    const previous = anchors[index - 1]!;
    const next = anchors[index]!;
    if (center < (previous.right + next.left) / 2) return previous.column;
  }
  return anchors.at(-1)!.column;
}

function readRow({ line, layout }: { line: ScanLine; layout: Layout }) {
  const cells = layout.columns.map((): OcrWord[] => []);
  for (const word of line.words) cells[closestColumn({ word, anchors: layout.anchors })]!.push(word);
  return cells.map((words) => cellOf({ words, page: line.page }));
}

function isStopLine({ line, stop }: { line: ScanLine; stop: string[] }) {
  if (!stop.length) return false;
  const match = findLabel({ words: line.words, aliases: stop });
  return match !== undefined && (match.start === 0 || line.words[match.start]!.left - line.words[match.start - 1]!.right > 0.025);
}

function findHeader({ lines, columns }: { lines: ScanLine[]; columns?: ScanColumn[] }) {
  for (const [index, line] of lines.entries()) {
    const layout = columns ? heading({ line, columns }) : inferHeading({ line, next: lines[index + 1] });
    if (layout) return { layout, index };
  }
}

function appendRows({ lines, layout, stop, rows }: { lines: ScanLine[]; layout: Layout; stop: string[]; rows: ExtractCell[][] }) {
  for (const line of lines) {
    if (isStopLine({ line, stop })) break;
    const row = readRow({ line, layout });
    if (row.filter(({ raw }) => raw).length < Math.min(2, layout.columns.length)) continue;
    if (rows.length === maxExtractRows) throw new Error(`Found more than ${maxExtractRows} rows. Choose a smaller page range.`);
    rows.push(row);
  }
}

export function extractTable({ pages, schema }: { pages: OcrPage[]; schema: TableSchema }) {
  const rows: ExtractCell[][] = [];
  const stop = (schema.stopLabels ?? []).map(labelKey).filter(Boolean);
  const layout = pages.reduce<Layout | undefined>((last, page) => {
    const lines = visualLines(page);
    const header = findHeader({ lines, columns: schema.columns ?? last?.columns });
    const current = header?.layout ?? last;
    if (current) appendRows({ lines: header ? lines.slice(header.index + 1) : lines, layout: current, stop, rows });
    return current;
  }, undefined);
  if (!layout || !rows.length) throw new Error('No table rows found. Use the exact column headings or choose a different page range.');
  return { columns: layout.columns, rows };
}
