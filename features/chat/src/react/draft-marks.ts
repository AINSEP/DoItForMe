/**
 * Where the text in one composer's drafts came from, kept per conversation. Jini keeps one origin per
 * draft and counts pasted and dropped text as typed, so insertions are recorded here as they happen.
 * A mark stays through edits and conversation changes until the draft is sent or emptied.
 */
export type DraftMarks = {
  /** Some of the text was pasted or dropped, or nobody saw where it came from. */
  inserted: boolean;
  /** A leading command in this draft may not be the person's own. */
  foreignCommand: boolean;
};
type Draft = DraftMarks & { text: string };

const clean: DraftMarks = { inserted: false, foreignCommand: false };
const unknown: DraftMarks = { inserted: true, foreignCommand: true };
/** Marked texts that left the composer, so a refused or held message keeps its marks when it comes back. */
const keptTexts = 20;

/** An insertion after a complete leading command leaves that command as it was. */
function followsCommand(draft: string, start: number) {
  const command = /^\/skill-group-\S*\s/u.exec(draft)?.[0];
  return command !== undefined && start >= command.length;
}

const join = (a: DraftMarks, b: DraftMarks): DraftMarks =>
  ({ inserted: a.inserted || b.inserted, foreignCommand: a.foreignCommand || b.foreignCommand });

export function createDraftMarks() {
  const drafts = new Map<string, Draft>();
  const left: (DraftMarks & { text: string })[] = [];
  const at = (key: string) => drafts.get(key) ?? { ...clean, text: '' };
  const keep = ({ text, ...marks }: Draft) => {
    if (!marks.inserted || !text.trim()) return;
    left.push({ ...marks, text: text.trim() });
    if (left.length > keptTexts) left.shift();
  };
  /** Text that arrives whole, not key by key, may be a kept one coming back. */
  const returned = (before: string, draft: string): DraftMarks => left
    .filter(({ text }) => !before.includes(text) && draft.includes(text) && draft.length - before.length >= Math.max(text.length, 2))
    .reduce(join, clean);
  const update = (key: string, draft: string) => {
    const known = at(key);
    if (!draft) {
      if (!known.text) return;
      keep(known);
      drafts.set(key, { ...clean, text: '' });
      return;
    }
    drafts.set(key, { ...join(known, returned(known.text, draft)), text: draft });
  };
  return {
    read: at,
    update,
    keep: (key: string, text: string) => keep({ ...at(key), text }),
    /** A composer appeared with this draft. Text it has not seen here before has an unknown source. */
    open: (key: string, draft: string) => {
      if (draft && drafts.get(key)?.text !== draft) drafts.set(key, { ...unknown, text: draft });
    },
    insert: (key: string, { draft, start }: { draft: string; start: number }) => {
      const foreign = { inserted: true, foreignCommand: !followsCommand(draft, start) };
      drafts.set(key, { ...join(at(key), foreign), text: at(key).text });
    },
    /** A picked command replaced the whole draft. */
    reset: (key: string, text: string) => { drafts.set(key, { ...clean, text }); },
  };
}
