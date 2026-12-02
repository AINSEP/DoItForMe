type Line = { type: 'keep' | 'add' | 'remove'; text: string };
const linesOf = (text: string | null) => text === null ? [] : text.replace(/\r\n/gu, '\n').trimEnd().split('\n');

function countEqual(left: string[], right: string[]) {
  let count = 0;
  while (count < Math.min(left.length, right.length) && left[count] === right[count]) count++;
  return count;
}

function matchingLengths(before: string[], after: string[], width: number, cells: number) {
  const lengths = new Uint16Array(cells);
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      const offset = i * width + j;
      lengths[offset] = before[i] === after[j] ? lengths[offset + width + 1]! + 1
        : Math.max(lengths[offset + width]!, lengths[offset + 1]!);
    }
  }
  return lengths;
}

function lineChanges(before: string[], after: string[]): Line[] {
  const width = after.length + 1;
  const cells = (before.length + 1) * width;
  if (cells > 250_000) return [...before.map((text) => ({ type: 'remove' as const, text })), ...after.map((text) => ({ type: 'add' as const, text }))];
  const lengths = matchingLengths(before, after, width, cells);
  const result: Line[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    const offset = i * width + j;
    if (i < before.length && j < after.length && before[i] === after[j]) {
      result.push({ type: 'keep', text: before[i++]! });
      j++;
    } else if (i < before.length && (j === after.length || lengths[offset + width]! >= lengths[offset + 1]!)) {
      result.push({ type: 'remove', text: before[i++]! });
    } else result.push({ type: 'add', text: after[j++]! });
  }
  return result;
}

export function skillDiff({ before, after }: { before: string | null; after: string }): Line[] {
  const left = linesOf(before);
  const right = linesOf(after);
  const prefix = countEqual(left, right);
  const suffix = countEqual(left.slice(prefix).reverse(), right.slice(prefix).reverse());
  return [
    ...left.slice(0, prefix).map((text) => ({ type: 'keep' as const, text })),
    ...lineChanges(left.slice(prefix, left.length - suffix), right.slice(prefix, right.length - suffix)),
    ...left.slice(left.length - suffix).map((text) => ({ type: 'keep' as const, text })),
  ];
}
