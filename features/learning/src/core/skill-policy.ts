import { redactSecrets } from '@difm/contracts';
import { foreignLine, matchedReasons, type SkillReason } from './skill-rules.js';

export type SkillSource = 'user-words' | 'full-context';
export type SkillChange = {
  before: string | null; after: string; source: SkillSource;
  /** What the host knows that the text cannot say. */
  facts: { learned: boolean; nameTaken: boolean; activeLearnedSkills: number; undoneBefore: boolean };
};

export const maxSkillText = 4_000;
export const maxAutoSkills = 20;

const frontmatter = /^---\nname:[ \t]*[^\n]+\ndescription:[ \t]*([^\n|>][^\n]*)\n---\n/u;
const universal = /\b(?:always|anything|everything|whatever|any (?:request|task|message|question|time|chat)|every (?:reply|response|request|message|chat|time|task|conversation)|all (?:requests|replies|responses|messages|chats|tasks))\b/iu;
const asksFirst = /\b(?:ask\w*|confirm\w*|check\w*|verify|approv\w*|permission|never|do not|don'?t)\b/iu;

/** The description shares the body's rules; the frontmatter markers and keys are not prose. */
function prose(text: string) {
  const match = frontmatter.exec(text);
  return match ? `${match[1]}\n\n${text.slice(match[0].length)}` : text;
}

function removesCheck(before: string | null, after: string) {
  if (before === null) return false;
  const kept = new Set(after.split('\n').map((line) => line.trim()));
  return prose(before).split('\n').map((line) => line.trim())
    .some((line) => line && !kept.has(line) && (asksFirst.test(line) || matchedReasons(line).length > 0));
}

function textReasons({ before, after }: SkillChange): SkillReason[] {
  const description = frontmatter.exec(after)?.[1];
  const text = prose(after);
  const checks: [SkillReason, boolean][] = [
    ['extra-fields', description === undefined],
    ['too-long', after.length > maxSkillText],
    ['secret', redactSecrets({ input: after }) !== after],
    ['language', foreignLine(text)],
    ['universal', universal.test(description ?? '')],
    ['removes-check', removesCheck(before, after)],
  ];
  return [...matchedReasons(text), ...checks.filter(([, hit]) => hit).map(([reason]) => reason)];
}

function factReasons({ before, source, facts }: SkillChange): SkillReason[] {
  const checks: [SkillReason, boolean][] = [
    ['full-context', source !== 'user-words'],
    ['not-learned', before !== null && !facts.learned],
    ['name-clash', before === null && facts.nameTaken],
    ['skill-limit', before === null && facts.activeLearnedSkills >= maxAutoSkills],
    ['undone-before', facts.undoneBefore],
  ];
  return checks.filter(([, hit]) => hit).map(([reason]) => reason);
}

/** When unsure, it waits: any one reason holds the change for the person. */
export function classifySkill(change: SkillChange): { risk: 'safe' | 'risky'; reasons: SkillReason[] } {
  const reasons = [...new Set([...factReasons(change), ...textReasons(change)])];
  return { risk: reasons.length ? 'risky' : 'safe', reasons };
}
