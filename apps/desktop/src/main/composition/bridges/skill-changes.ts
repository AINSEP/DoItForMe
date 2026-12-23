import { userWords } from '@difm/learning';
import type { LearningSkills } from '@difm/learning/adapters';
import type { DesktopLearning } from '../slices/learning.ts';
import type { bindSkillLearning } from '../../plugins/skill-learning.ts';
import type { SkillLearningStore } from './extensions-adapters.ts';

type Ports = {
  learning: DesktopLearning; skills: SkillLearningStore; skillLearning: ReturnType<typeof bindSkillLearning>;
  packages: { list: () => readonly { skills: readonly { name: string }[] }[] };
  changed: () => void;
};

function learningSkills({ skills, skillLearning, packages, changed }: Ports): LearningSkills {
  const previous = (key: string) => ({ previousVersionId: skills.history(key).versions[1]?.id ?? null });
  return {
    current: (key) => {
      const head = skills.head(key);
      return head && !head.archived ? { versionId: head.versionId, name: head.name, text: skills.read(head) } : undefined;
    },
    taken: (name) => packages.list().some((plugin) => plugin.skills.some((skill) => skill.name === name)) || skills.list().some((skill) => skill.name === name),
    accept: (reviewId) => {
      const proposal = skills.reviews.read(reviewId);
      skills.accept(proposal);
      changed();
      return previous(proposal.key);
    },
    acceptReviewed: async (reviewId) => { const saved = await skillLearning.accept(reviewId); changed(); return saved; },
    reject: (reviewId) => { skillLearning.reject(reviewId); changed(); },
    restore: (input) => { skills.rollback(input); changed(); },
    archive: ({ key, expectedVersionId }) => { skills.archive(key, expectedVersionId, true); changed(); },
    unarchive: ({ key, expectedVersionId }) => { skills.archive(key, expectedVersionId, false); changed(); },
    find: (key) => {
      const head = skills.head(key);
      return head && { versionId: head.versionId, text: skills.read(head), archived: Boolean(head.archived) };
    },
    learned: () => skills.list().filter(({ key, archived }) => key.startsWith('learned:') && !archived).map(({ key, lastUsedAt, useCount }) => {
      const { content, versions } = skills.history(key);
      return { key, text: content, useCount, lastActiveAt: Math.max(lastUsedAt ?? 0, versions[0]?.createdAt ?? 0) };
    }),
  };
}

/** Joins the Skills store and its proposer to the learning ledger, which decides what applies. */
export function connectSkillChanges(ports: Ports) {
  const { service } = ports.learning;
  service.connectSkills(learningSkills(ports));
  ports.skillLearning.connect({
    words: ({ messages, skills }) => {
      const { input, held } = userWords({ messages, typed: service.wasTyped });
      return { input: { ...input, skills }, held };
    },
    isLearned: service.learnedText,
    mayReadChat: () => {
      const { reviewsToday, dailyCap } = service.settings();
      if (reviewsToday >= dailyCap) return false;
      service.countReview();
      return true;
    },
    proposed: service.skillProposed,
    decided: service.skillDecided,
  });
  return ports.skillLearning;
}
