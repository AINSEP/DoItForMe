/**
 * May a memory the assistant wrote in a chat turn be saved without asking? Only when what it claims is said,
 * in the same order, by one sentence of the person's typed message. The model writes the text after it may
 * have read pages or files, so this compares words and needs no record of what was read.
 */
const negation = /^(?:not|never|no|none|nothing|nobody|neither|nor|without|except|unless|nunca|sin|jamás|tampoco|stop(?:s|ped|ping)?|avoid(?:s|ed|ing)?|dislik(?:e|es|ed|ing)|refus(?:e|es|ed|ing))$/u;
const question = /[?？¿]|^\s*(?:what|why|how|who|which|does|do you|can you|could you|would you|is it|am i|are you|should i)\b/iu;
// Words a restatement needs ("The user prefers ...") that do not add a claim of their own.
const filler = new Set(('a an the user users prefer like want is are am be been being has have had their they them he she his her it its '
  + 'to of for in on at as and or with that this these those who which do does i me my mine we our').split(' ').map(stem));

function stem(word: string) {
  return word.replace(/(?<=..)(?:ies|ied)$/u, 'y').replace(/(?<=...)(?:ing|ed)$/u, '').replace(/(?<=..)(?:es|s)$/u, '')
    .replace(/(?<=..)e$/u, '').replace(/(?<=..)(\p{L})\1$/u, '$1');
}

function expand(text: string) {
  return text.replace(/’/gu, "'").replace(/\bcan't\b/giu, 'can not').replace(/\bwon't\b/giu, 'will not')
    .replace(/\bcannot\b/giu, 'can not').replace(/n't\b/giu, ' not').replace(/'s\b/giu, '').replace(/,(?!\d)/gu, ' ');
}

const words = (text: string) => expand(text).match(/[\p{L}\p{N}](?:[\p{L}\p{N}@._:+/',%-]*[\p{L}\p{N}%])?/gu) ?? [];
const negations = (all: readonly string[]) => all.map((word) => word.toLowerCase()).filter((word) => negation.test(word)).map(stem).sort().join(' ');
/** Numbers, addresses and names (a capital after the first word) must be the very same word. */
const exact = (word: string, index: number) => /[\p{N}@/]|\.\p{L}/u.test(word) || (index > 0 && /^\p{Lu}/u.test(word));

const claimed = (word: string) => !filler.has(stem(word.toLowerCase()));

/** Order matters ("Kim, not Sam"), so the proposal's claims must be one unbroken run of the sentence's. */
function covers({ proposed, sentence }: { proposed: readonly string[]; sentence: string }) {
  const said = words(sentence);
  if (negations(said) !== negations(proposed)) return false;
  const heard = said.filter(claimed).map((word) => word.toLowerCase());
  const wanted = proposed.map((word, index) => ({ lower: word.toLowerCase(), verbatim: exact(word, index) })).filter(({ lower }) => claimed(lower));
  return heard.some((_, start) => wanted.every(({ lower, verbatim }, at) => {
    const word = heard[start + at] ?? '';
    return verbatim ? word === lower : stem(word) === stem(lower);
  }));
}

/** `typedMessage` is this turn's message only when the person typed it, with nothing pasted or attached. */
export function groundedInTypedMessage({ proposal, typedMessage }: { proposal: string; typedMessage?: string }) {
  const proposed = words(proposal);
  const claims = proposed.some(claimed);
  if (!typedMessage || !claims) return false;
  return typedMessage.split(/(?<=[.!?。？！])\s+|\n+/u).some((sentence) => !question.test(sentence) && covers({ proposed, sentence }));
}
