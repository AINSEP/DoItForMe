import { maxExtractValue, type ExtractCell, type OcrPage, type OcrWord, type Region, type ScanColumn } from '@difm/contracts';

export function bounds(words: OcrWord[]): Region {
  return {
    left: Math.min(...words.map(({ left }) => left)),
    right: Math.max(...words.map(({ right }) => right)),
    top: Math.min(...words.map(({ top }) => top)),
    bottom: Math.max(...words.map(({ bottom }) => bottom)),
  };
}

export type ScanLine = { page: number; words: OcrWord[]; box: Region };
const middle = ({ top, bottom }: Region) => (top + bottom) / 2;

export function visualLines({ page, lines }: OcrPage): ScanLine[] {
  const words = lines.flatMap(({ words }) => words).sort((a, b) => middle(a) - middle(b));
  const output: ScanLine[] = [];
  for (const word of words) {
    const line = output.at(-1);
    const center = middle(word);
    if (line && Math.abs(center - middle(line.box)) <= (word.bottom - word.top) * 0.55) {
      line.words.push(word);
      line.box.top = Math.min(word.top, line.box.top);
      line.box.bottom = Math.max(word.bottom, line.box.bottom);
    } else output.push({ page, words: [word], box: { ...word } });
  }
  return output.map(({ words, ...line }) => {
    words.sort((a, b) => a.left - b.left);
    return { ...line, words, box: bounds(words) };
  });
}

export function cellOf({ words, page, raw }: { words: OcrWord[]; page: number; raw?: string }): ExtractCell {
  if (!words.length) return { raw: '' };
  const text = (raw ?? words.map((word) => word.text).join(' ')).trim();
  const truncated = text.length > maxExtractValue ? true : undefined;
  return { raw: text.slice(0, maxExtractValue), truncated, source: { page, ...bounds(words) } };
}

export const labelKey = (label: string) => label.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const aliasKeys = ({ name, labels = [] }: ScanColumn) =>
  [name, ...labels].map(labelKey).filter(Boolean).sort((a, b) => b.length - a.length);

function isInlineLabel(inline: RegExpMatchArray | null, aliases: string[]): inline is RegExpMatchArray {
  return inline !== null && aliases.includes(labelKey(inline[1]!));
}

function continuesLabel(aliases: string[], key: string) {
  return !key || aliases.some((alias) => alias.startsWith(key + ' '));
}

function labelAt({ words, aliases, index }: { words: OcrWord[]; aliases: string[]; index: number }) {
  let phrase = '';
  let match: { start: number; end: number; words: OcrWord[]; inline: string } | undefined;
  for (let end = index; end < Math.min(words.length, index + 12); end++) {
    const previous = labelKey(phrase);
    phrase += (end === index ? '' : ' ') + words[end]!.text;
    const key = labelKey(phrase);
    const inline = phrase.match(/^(.+?)[:=]\s*(.+)$/u);
    if (isInlineLabel(inline, aliases)) {
      return { start: index, end: end + 1, words: words.slice(index, end + 1), inline: inline[2]! };
    }
    if (aliases.includes(key) && key !== previous) match = { start: index, end: end + 1, words: words.slice(index, end + 1), inline: '' };
    if (!continuesLabel(aliases, key)) break;
  }
  return match;
}

export function findLabel({ words, aliases, start = 0 }: { words: OcrWord[]; aliases: string[]; start?: number }) {
  for (let index = start; index < words.length; index++) {
    const match = labelAt({ words, aliases, index });
    if (match) return match;
  }
}
