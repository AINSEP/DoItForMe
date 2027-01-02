export function contentDiff(before: string, after: string) {
  if (before === after) return [];
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd--; newEnd--; }
  const preview = (value: string, end: number) => value.slice(start, Math.min(end, start + 1500)) + (end > start + 1500 ? ' …' : '');
  return [
    'Page changed at character ' + (start + 1),
    ...(oldEnd > start ? ['− ' + preview(before, oldEnd)] : []),
    ...(newEnd > start ? ['+ ' + preview(after, newEnd)] : []),
  ];
}
