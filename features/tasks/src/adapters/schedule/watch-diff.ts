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

type FeedItem = { key: string; text: string };

export function feedDiff(before: FeedItem[], after: FeedItem[]) {
  const old = new Map(before.map(({ key, text }) => [key, text]));
  const current = new Map(after.map(({ key, text }) => [key, text]));
  const diff: string[] = [];
  for (const [key, text] of current) {
    if (!old.has(key)) diff.push('+ ' + text);
    else if (old.get(key) !== text) diff.push('Updated: ' + text);
  }
  for (const [key, text] of old) {
    if (!current.has(key)) diff.push('− ' + text);
  }
  return diff.length > 12 ? [...diff.slice(0, 12), `… ${diff.length - 12} more changes`] : diff;
}
