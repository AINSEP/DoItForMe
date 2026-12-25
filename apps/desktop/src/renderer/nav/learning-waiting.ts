type Translate = (key: string, vars?: Record<string, string>) => string;

/** Link attributes that show the waiting count on the Learning row. Other rows, and a count of zero, add nothing. */
export function waitingAttributes({ id, name, waiting, t }: { id: string; name: string; waiting: number; t: Translate }) {
  if (id !== 'learning' || waiting < 1) return {};
  const count = String(waiting);
  return { linkAttributes: { 'data-count': `(${count})`, 'aria-label': t('{name}, {count} waiting', { name, count }) } };
}
