import type { LearningEvent } from '@difm/contracts/learning';
import { keptSkill, planCuration } from '../core/curator.js';
import { eventOf, recordEvent, type LearningContext, type LearningSkills, type UndoPlan } from './context.js';
import { LearningError } from '../core/learning-error.js';
import { isLearnedText } from './skill-changes.js';

/** Skill names: what was archived now, and what waits for the person. */
export type CuratorResult = { archived: string[]; waiting: string[] };

const nameOf = (key: string) => key.replace(/^learned:/u, '');

/** Archives the skill an entry is about, only while it still reads as it did when the entry was written. */
function archiveFor(skills: LearningSkills, event: LearningEvent) {
  const skill = skills.find(event.targetKey);
  if (!skill || skill.archived || skill.text !== event.beforeText) throw new LearningError('The skill has changed since this entry. Discard it.');
  const kept = keptSkill(event.riskReasons[0]);
  if (kept && skills.find(kept)?.archived !== false) throw new LearningError('The similar skill is gone, so keep this one. Discard this suggestion.');
  skills.archive({ key: event.targetKey, expectedVersionId: skill.versionId });
}

/** Only skills learning wrote itself and that still read as it left them; never one with a change waiting. */
function candidates(ctx: LearningContext, skills: LearningSkills) {
  return skills.learned().filter(({ key, text }) => isLearnedText(ctx, key, text)
    && !ctx.store.skillEvents(key).some(({ status }) => status === 'pending'));
}

/** Plain code, no model call. Each entry is written before anything changes, with the full text it is about. */
export function curateSkills(ctx: LearningContext): CuratorResult {
  const result: CuratorResult = { archived: [], waiting: [] };
  const { skills, store } = ctx;
  if (!skills) return result;
  const found = candidates(ctx, skills);
  const handled = store.curatorEvents().map(({ targetKey, beforeText }) => ({ key: targetKey, text: beforeText }));
  const changes = planCuration({ skills: found, handled, now: ctx.now() });
  for (const { key, reason } of changes) {
    const unused = reason === 'unused';
    const event = recordEvent(ctx, { kind: 'curator', action: 'archived', targetKey: key, beforeText: found.find((skill) => skill.key === key)?.text ?? null,
      risk: unused ? 'safe' : 'risky', riskReasons: [reason], status: 'pending', trigger: 'curator' });
    if (!unused || !store.settings().autoApply) { result.waiting.push(nameOf(key)); continue; }
    archiveFor(skills, event);
    store.settle({ id: event.id, status: 'applied', decidedAt: ctx.now() });
    result.archived.push(nameOf(key));
  }
  if (changes.length) ctx.changed();
  return result;
}

export function decideCurator(ctx: LearningContext, event: LearningEvent, accept: boolean) {
  if (accept) {
    if (!ctx.skills) throw new LearningError('Skills are unavailable.');
    archiveFor(ctx.skills, event);
  }
  ctx.store.settle({ id: event.id, status: accept ? 'applied' : 'rejected', decidedAt: ctx.now() });
  ctx.changed();
  return eventOf(ctx, event.id);
}

export function curatorUndoPlan({ skills }: LearningContext, event: LearningEvent): UndoPlan {
  const skill = skills?.find(event.targetKey);
  if (!skills || !skill?.archived || skill.text !== event.beforeText) return { refusal: 'This skill is no longer archived as it was.' };
  return { apply: () => skills.unarchive({ key: event.targetKey, expectedVersionId: skill.versionId }) };
}
