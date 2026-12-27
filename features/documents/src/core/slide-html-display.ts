import { prettifyHtml } from '@jini-ai/core/text';
import { maxSlideHtml } from '@difm/contracts';

export function formatSlideHtml(html: string) {
  // Deeply nested markup can expand quadratically when indented.
  if ((html.match(/</gu)?.length ?? 0) > 1000) return html;
  const formatted = prettifyHtml({ html });
  return formatted.length <= maxSlideHtml ? formatted : html;
}

function sharedPrefix(before: string, after: string) {
  let index = 0;
  while (index < before.length && before[index] === after[index]) index++;
  return index;
}

function sharedSuffix(before: string, after: string, prefix: number) {
  let count = 0;
  const limit = Math.min(before.length, after.length) - prefix;
  while (count < limit && before[before.length - count - 1] === after[after.length - count - 1]) count++;
  return count;
}

function authoredOffset(source: string, shown: string, end: number) {
  let offset = 0;
  for (let index = 0; index < end; index++) {
    if (shown[index] === '\n' && source[offset] === '\r') {
      offset += source[offset + 1] === '\n' ? 2 : 1;
    } else if (shown[index] === source[offset]) offset++;
  }
  return offset;
}

/** Apply the typed replacement to the authored source. Shared indentation only inserts whitespace. */
export function applySlideHtmlInput({ source, shown, typed }: { source: string; shown: string; typed: string }) {
  const first = sharedPrefix(shown, typed);
  const last = sharedSuffix(shown, typed, first);
  const start = authoredOffset(source, shown, first);
  const end = authoredOffset(source, shown, shown.length - last);
  return source.slice(0, start) + typed.slice(first, typed.length - last) + source.slice(end);
}
