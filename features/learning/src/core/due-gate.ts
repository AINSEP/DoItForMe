import type { LearningTrigger } from '@difm/contracts/learning';

export type TurnFacts = {
  status: string;
  userText: string;
  /** Successful assistant turns in this chat so far, including this one. */
  successfulTurnsInChat: number;
};
export type GateLimits = { paused: boolean; reviewsToday: number; dailyCap: number; selfReview: boolean; fastApiOnly: boolean };
export type GateResult = { due: true; trigger: LearningTrigger } | { due: false; reason: 'failed' | 'paused' | 'cap' | 'self' | 'fast-api' | 'not-due' };

const rememberCues = /\b(?:remember|from now on|next time|i prefer|i like|i always|i never|always|never|keep in mind|for future)\b|recuerda|a partir de ahora|prefiero/iu;
const correctionCues = /^\s*(?:no[,. !]|nope|actually|that'?s (?:wrong|not)|wrong|i said|i meant|not what i)|\bthat'?s wrong\b|\bi said\b|\bnot like that\b|\bno, /iu;
export const periodicEvery = 8;

export function reviewDue({ facts, limits }: { facts: TurnFacts; limits: GateLimits }): GateResult {
  if (facts.status !== 'succeeded') return { due: false, reason: 'failed' };
  if (limits.selfReview) return { due: false, reason: 'self' };
  if (limits.fastApiOnly) return { due: false, reason: 'fast-api' };
  if (limits.paused) return { due: false, reason: 'paused' };
  if (limits.reviewsToday >= limits.dailyCap) return { due: false, reason: 'cap' };
  if (rememberCues.test(facts.userText)) return { due: true, trigger: 'remember' };
  if (correctionCues.test(facts.userText)) return { due: true, trigger: 'correction' };
  if (facts.successfulTurnsInChat > 0 && facts.successfulTurnsInChat % periodicEvery === 0) return { due: true, trigger: 'periodic' };
  return { due: false, reason: 'not-due' };
}
