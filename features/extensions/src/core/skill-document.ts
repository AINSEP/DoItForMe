/** A skill file split into what a person reads: its one-line description and its Markdown body. */
export function parseSkillDocument(text: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u.exec(text);
  if (!match) return { description: '', body: text };
  return { description: frontmatterDescription(match[1]!.split(/\r?\n/u)), body: text.slice(match[0].length) };
}

/** YAML `description:` on one line, quoted, or folded over indented lines. Nothing else is needed here. */
function frontmatterDescription(lines: readonly string[]) {
  const start = lines.findIndex((line) => line.startsWith('description:'));
  if (start < 0) return '';
  const first = lines[start]!.slice('description:'.length).trim();
  const rest: string[] = [];
  for (let at = start + 1; at < lines.length && /^\s/u.test(lines[at]!); at++) rest.push(lines[at]!.trim());
  const value = [/^[>|][+-]?$/u.test(first) ? '' : first, ...rest].filter(Boolean).join(' ');
  return /^(["']).*\1$/u.test(value) ? value.slice(1, -1) : value;
}
