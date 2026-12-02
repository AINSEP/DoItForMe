import type { FieldsSchema, OcrPage } from '../../contracts/ocr.ts';
import { aliasKeys, cellOf, findLabel, labelKey, visualLines, type ScanLine } from './layout.ts';

function nextLineValue({ line, next, aliases }: { line: ScanLine; next?: ScanLine; aliases: string[] }) {
  if (!next || next.page !== line.page || next.box.top - line.box.bottom > 1.6 * (line.box.bottom - line.box.top)) return [];
  if (Math.abs(line.box.left - next.box.left) > 0.045 || findLabel({ words: next.words, aliases })) return [];
  return next.words;
}

function fieldValue({ line, next, field, aliases }: {
  line: ScanLine; next?: ScanLine; field: FieldsSchema['fields'][number]; aliases: string[];
}) {
  const match = findLabel({ words: line.words, aliases: aliasKeys(field) });
  if (!match) return;
  const { end, inline, words } = match;
  const following = findLabel({ words: line.words, aliases, start: end });
  const tail = line.words.slice(end, following?.start).filter(({ text }) => labelKey(text) || /\p{Sc}|[=%+]/u.test(text));
  if (inline) return cellOf({ words: [words.at(-1)!, ...tail], page: line.page,
    raw: [inline, ...tail.map(({ text }) => text)].join(' ') });
  if (tail.length) return cellOf({ words: tail, page: line.page });
  if (following) return;
  const below = nextLineValue({ line, next, aliases });
  if (below.length) return cellOf({ words: below, page: line.page });
}

export function extractFields({ pages, schema }: { pages: OcrPage[]; schema: FieldsSchema }) {
  const lines = pages.flatMap(visualLines);
  const aliases = schema.fields.flatMap(aliasKeys);
  const row = schema.fields.map((field) => {
    if (field.locate === 'firstLine' && lines[0]) return cellOf(lines[0]);
    for (const [index, line] of lines.entries()) {
      const cell = fieldValue({ line, next: lines[index + 1], field, aliases });
      if (cell) return cell;
    }
    return { raw: '' };
  });
  return { columns: schema.fields.map(({ locate: _locate, ...column }) => column), rows: [row] };
}
