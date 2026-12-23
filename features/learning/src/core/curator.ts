/** A learned skill nobody read or changed for this long is archived. Long on purpose: a quarterly or
 * half-yearly routine still counts as used, and Undo brings an archived skill back. */
export const unusedSkillDays = 180;
/** The share of distinct words two skills must have in common to look like the same skill. */
const overlapShare = 0.7;
/** Shorter skills share too many ordinary words to compare. */
const fewestWords = 6;

export type CuratorSkill = { key: string; text: string; lastActiveAt: number; useCount: number };
export type CuratorChange = { key: string; reason: string };

const overlapPrefix = 'overlap:';
/** The skill an overlap entry says to keep, or undefined for any other reason. */
export const keptSkill = (reason = '') => reason.startsWith(overlapPrefix) ? reason.slice(overlapPrefix.length) : undefined;

const wordsOf = (text: string) => new Set(text.replace(/^(?:name:.*|description:)/gmu, '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu));

function alike(a: Set<string>, b: Set<string>) {
  if (Math.min(a.size, b.size) < fewestWords) return false;
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / (a.size + b.size - shared) >= overlapShare;
}

/** What to archive (unused) and what to suggest (overlap). `handled` holds earlier curator entries: the same
 * text is never raised twice, whatever the person did with it. */
export function planCuration({ skills, handled, now }: {
  skills: readonly CuratorSkill[]; handled: readonly { key: string; text: string | null }[]; now: number;
}): CuratorChange[] {
  const fresh = skills.filter(({ key, text }) => !handled.some((old) => old.key === key && old.text === text));
  const unused = new Set(fresh.filter(({ lastActiveAt }) => now - lastActiveAt >= unusedSkillDays * 86_400_000).map(({ key }) => key));
  // The most used, then most recent, skill of a group is the one to keep.
  const kept: { key: string; words: Set<string> }[] = [];
  const overlaps: CuratorChange[] = [];
  const ranked = fresh.filter(({ key }) => !unused.has(key))
    .sort((a, b) => b.useCount - a.useCount || b.lastActiveAt - a.lastActiveAt || a.key.localeCompare(b.key));
  for (const { key, text } of ranked) {
    const words = wordsOf(text);
    const twin = kept.find((other) => alike(other.words, words));
    if (twin) overlaps.push({ key, reason: overlapPrefix + twin.key });
    else kept.push({ key, words });
  }
  return [...[...unused].map((key) => ({ key, reason: 'unused' })), ...overlaps];
}
