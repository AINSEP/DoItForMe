// No imports: the tool coverage test loads this file in plain Node, so it reads examples as search does.
const marker = /\bExample(?:s| requests)?:/u;
const quoted = /["“]([^"“”]+)["”]/gu;

/** Splits the closing "Keywords:" and "Examples:" part of a tool description into words and quoted requests. */
export function descriptionTail(description: string) {
  const trimmed = description.trimEnd();
  const start = [...trimmed.matchAll(/^Keywords:/gmu)].at(-1)?.index;
  // Without a keyword line, only the last line can close the description.
  const tail = trimmed.slice(start ?? trimmed.lastIndexOf('\n') + 1);
  const examples = tail.search(marker);
  const phrases = examples === -1 ? [] : [...tail.slice(examples).matchAll(quoted)].map((match) => match[1]!);
  const words = /^Keywords:[ \t]*(.*)$/mu.exec(tail)?.[1]?.split(marker)[0]?.trim();
  return { words: words || undefined, phrases };
}
