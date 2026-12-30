import { escapeRegExp } from '@jini-ai/core/text';

function countLines({ text }: { text: string }) {
  return (text.match(/\r\n|\r|\n/gu)?.length ?? 0) + 1;
}

function cueStart({ prefix }: { prefix: string }) {
  const cue = prefix.replace(/\r\n?/gu, '\n').split(/\n[\t ]*\n/u).at(-1);
  return cue?.match(/^((?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3})[\t ]+-->[\t ]+/mu)?.[1]?.replace(',', '.');
}

export function quoteLocation({ text, quote, page, timed }: { text: string; quote: string; page: number | null; timed?: boolean }) {
  const words = quote.trim().split(/\s+/u).map((word) => escapeRegExp({ text: word }));
  const match = new RegExp(words.join('\\s+'), 'u').exec(text);
  if (!match) throw new Error('A proposed quote could not be found in the source. Read the excerpt again and use its wording.');
  const excerpt = match[0].replace(/\s+/gu, ' ');
  if (page !== null) return { quote: excerpt, location: `Page ${page}` };
  const prefix = text.slice(0, match.index);
  const time = timed ? cueStart({ prefix }) : undefined;
  if (time) return { quote: excerpt, location: time };
  const first = countLines({ text: prefix });
  const last = first + countLines({ text: match[0] }) - 1;
  return { quote: excerpt, location: first === last ? `Line ${first}` : `Lines ${first}–${last}` };
}
