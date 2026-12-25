/**
 * A tool description is written for a model by an outside server: prose with `<example>` blocks and JSON.
 * This only splits the text into parts to lay out. Every part stays text; nothing here is ever HTML.
 */
export type DescriptionBlock = { readonly kind: 'paragraph'; readonly text: string } | { readonly kind: 'example'; readonly text: string };

const wrapper = /<\/?examples>/giu;
const example = /<example(?:\s[^<>]*)?>([\s\S]*?)<\/example>/giu;
const leftover = /<\/?examples?\b/iu;
/** A sentence ends at a stop followed by a new sentence, not at the stop inside "e.g.". */
const firstSentence = /^[\s\S]*?(?<!\b(?:e\.g|i\.e|vs|etc))[.!?](?=$|\s+[^a-z\s])/u;
/** Longer than this can be clipped by the two-line summary, so the full text stays reachable. */
const summaryFits = 90;

const collapse = (text: string) => text.replace(/\s+/gu, ' ').trim();

function paragraphs(text: string): DescriptionBlock[] {
  return text.split(/\n\s*\n/u).map((part) => part.trim()).filter(Boolean).map((part) => ({ kind: 'paragraph', text: part }));
}

/** An unclosed or stray example tag means the structure cannot be trusted, so the whole text stays plain. */
export function descriptionBlocks(description: string): DescriptionBlock[] {
  const parts = description.replace(wrapper, '\n\n').split(example);
  // `split` alternates the text between examples with what each example captured.
  if (parts.some((part, index) => index % 2 === 0 && leftover.test(part))) return paragraphs(description);
  return parts.flatMap((part, index): DescriptionBlock[] => {
    if (index % 2 === 0) return paragraphs(part);
    return part.trim() ? [{ kind: 'example', text: part.replace(/^\s*\n|\s+$/gu, '') }] : [];
  });
}

export function descriptionSummary(description: string): { summary: string; more: boolean } {
  const first = descriptionBlocks(description).find(({ kind }) => kind === 'paragraph')?.text ?? '';
  const flat = collapse(first);
  const summary = firstSentence.exec(flat)?.[0] ?? flat;
  return { summary, more: summary !== collapse(description) || summary.length > summaryFits };
}
