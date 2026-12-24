import type { LearningEvent, LearningTrigger } from '@difm/contracts/learning';
import { planApplies } from '../core/policy.js';
import { classifySkill, type SkillSource } from '../core/skill-policy.js';
import type { SkillReason } from '../core/skill-rules.js';
import { eventOf, recordEvent, type LearningContext, type LearningSkills, type UndoPlan } from './context.js';
import { LearningError } from '../core/learning-error.js';

export type SkillProposed = {
  reviewId: string; runId: string; conversationId: string; messageId: string; key: string; name: string;
  before: string | null; after: string; source: SkillSource; trigger: LearningTrigger;
  /** Reasons to wait that come from where the chat came from, not from the text. */
  held: SkillReason[];
};

const skillsOf = ({ skills }: LearningContext): LearningSkills => {
  if (!skills) throw new LearningError('Skills are unavailable.');
  return skills;
};

/** A skill is learning's own only while it still reads exactly as learning left it. */
export function isLearnedText({ store }: LearningContext, key: string, text: string) {
  return key.startsWith('learned:') && store.skillEvents(key).some((event) => event.status === 'applied' && event.afterText === text);
}

/** Held after the person undid or discarded a change to this skill, however it was worded, until they accept one. */
function turnedDown({ store }: LearningContext, key: string) {
  const [newest] = store.skillEvents(key).filter(({ decidedAt }) => decidedAt !== null)
    .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0));
  return newest?.status === 'undone' || newest?.status === 'rejected';
}

function factsFor(ctx: LearningContext, { key, name, before, after }: SkillProposed) {
  const skills = skillsOf(ctx);
  return {
    learned: before !== null && isLearnedText(ctx, key, before),
    nameTaken: before === null && skills.taken(name),
    activeLearnedSkills: ctx.store.autoSkillKeys().filter((other) => skills.current(other)).length,
    undoneBefore: turnedDown(ctx, key),
  };
}

/** Records one proposed skill change, and applies it when nothing holds it. The entry is written first,
 * so no change is ever live without one; if applying fails it stays waiting for review. */
export function recordSkillProposal(ctx: LearningContext, proposal: SkillProposed) {
  const { reviewId, key, before, after, source } = proposal;
  const verdict = classifySkill({ before, after, source, facts: factsFor(ctx, proposal) });
  const reasons = [...new Set([...proposal.held, ...verdict.reasons])];
  const risk = reasons.length ? 'risky' as const : 'safe' as const;
  const settings = ctx.store.settings();
  const [plan] = planApplies({ items: [{ risk, reasons: [] }], autoApply: settings.autoApply && !settings.paused,
    alreadyApplied: ctx.store.appliedInRun(proposal.runId) });
  const event = recordEvent(ctx, { kind: 'skill', action: before === null ? 'added' : 'edited', targetKey: key, beforeText: before, afterText: after,
    risk, riskReasons: reasons, status: 'pending', trigger: proposal.trigger, sourceRunId: proposal.runId,
    sourceConversationId: proposal.conversationId, sourceMessageId: proposal.messageId });
  ctx.store.linkSkill({ id: event.id, reviewId, baseVersionId: null });
  ctx.changed();
  if (plan !== 'apply') return event;
  const { previousVersionId } = skillsOf(ctx).accept(reviewId);
  settleSkillReview(ctx, { reviewId, accepted: true, previousVersionId });
  return eventOf(ctx, event.id);
}

/** The person accepted or discarded the proposal, here or on the Skills page. */
export function settleSkillReview(ctx: LearningContext, { reviewId, accepted, previousVersionId = null }: {
  reviewId: string; accepted: boolean; previousVersionId?: string | null;
}) {
  const event = ctx.store.byReview(reviewId);
  if (!event || event.status !== 'pending') return;
  ctx.store.linkSkill({ id: event.id, reviewId, baseVersionId: previousVersionId });
  ctx.store.settle({ id: event.id, status: accepted ? 'applied' : 'rejected', decidedAt: ctx.now() });
  ctx.changed();
}

export async function decideSkill(ctx: LearningContext, event: LearningEvent, accept: boolean) {
  const reviewId = ctx.store.skillLink(event.id)?.reviewId;
  if (!reviewId) throw new LearningError('The proposal behind this entry is gone.');
  const skills = skillsOf(ctx);
  if (!accept) skills.reject(reviewId);
  const saved = accept ? await skills.acceptReviewed(reviewId) : undefined;
  settleSkillReview(ctx, { reviewId, accepted: accept, previousVersionId: saved?.previousVersionId });
  return eventOf(ctx, event.id);
}

function changedSince(ctx: LearningContext, event: LearningEvent, text: string | undefined) {
  const later = ctx.store.skillEvents(event.targetKey).find((other) => other.id !== event.id && other.status === 'applied' && other.afterText === text);
  const name = event.targetKey.replace(/^[a-z-]+:/u, '');
  return { refusal: later && later.createdAt >= event.createdAt
    ? `A later change to the skill "${name}" is on top of this one. Undo that change first: it was made ${new Date(later.createdAt).toLocaleString('en')}.`
    : `The skill "${name}" has changed since this entry. Its History on the Skills page has every version.` };
}

export function skillUndoPlan(ctx: LearningContext, event: LearningEvent): UndoPlan {
  const skills = ctx.skills;
  if (!skills) return { refusal: 'Skills are unavailable.' };
  const head = skills.current(event.targetKey);
  if (!head || head.text !== event.afterText) return changedSince(ctx, event, head?.text);
  const versionId = ctx.store.skillLink(event.id)?.baseVersionId;
  if (versionId) return { apply: () => skills.restore({ key: event.targetKey, versionId, expectedVersionId: head.versionId }) };
  if (event.action !== 'added') return { refusal: 'The earlier version of this skill is unavailable.' };
  return { apply: () => skills.archive({ key: event.targetKey, expectedVersionId: head.versionId }) };
}
