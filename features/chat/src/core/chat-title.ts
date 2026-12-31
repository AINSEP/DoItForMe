/** Keep the first line as written in both the live chat list and saved history. */
export function chatTitle(content: string) {
  const line = content.trim().split('\n', 1)[0]!.trimEnd();
  if (line.length <= 60) return line;
  const prefix = line.slice(0, 60);
  const words = prefix.replace(/\S+$/u, '').trimEnd();
  // A single long token has no word boundary. Leave room for the ellipsis and keep surrogate pairs intact.
  return (words || prefix.slice(0, 59).replace(/[\uD800-\uDBFF]$/u, '')) + '…';
}
