import { fileDiff } from '@jini-ai/ui/file-diff';

type Line = { type: 'keep' | 'add' | 'remove'; text: string };

/** Line endings and blank ends are not changes, and every line ends the same way so the last one can match. */
const evenLines = (text: string | null) => text === null ? '' : text.replace(/\r\n/gu, '\n').trimEnd() + '\n';
const every = (type: Line['type'], text: string) => text.split('\n').slice(0, -1).map((line) => ({ type, text: line }));

export function skillDiff({ before, after }: { before: string | null; after: string }): Line[] {
  const old = evenLines(before);
  const current = evenLines(after);
  const { rows, bounded } = fileDiff(old, current, { layout: 'unified' });
  // Files too large to line up show as fully replaced.
  if (bounded) return [...every('remove', old), ...every('add', current)];
  return rows.map(({ left, right, changed }) => ({
    type: !changed ? 'keep' : left ? 'remove' : 'add', text: (left ?? right)!.text.slice(0, -1),
  }));
}
