import type { z } from 'zod';
import { skillRequest, type SkillInventory, type SkillReview } from '@difm/contracts';
import type { SkillLearningStore } from '../adapters/plugins/skill-learning-store.ts';

type Skills = Pick<SkillLearningStore, 'list' | 'reviews' | 'history' | 'rollback' | 'archive'>;
type Learning = {
  status: (request: Extract<z.output<typeof skillRequest>, { action: 'status' }>) => unknown;
  mark: (request: Extract<z.output<typeof skillRequest>, { action: 'mark' }>) => unknown;
  accept: (id: string) => Promise<unknown>;
  reject: (id: string) => void;
};

export function bindSkillReview({ skills, learning, changed }: { skills: Skills; learning: Learning; changed: () => void }) {
  return async (request: z.output<typeof skillRequest>) => {
    switch (request.action) {
      case 'list': return { managed: skills.list(), proposals: skills.reviews.list() } satisfies SkillInventory;
      case 'status': return learning.status(request);
      case 'mark': return learning.mark(request);
      case 'review': {
        const { id, key, name, before, after } = skills.reviews.read(request.id);
        return { id, key, name, before, after } satisfies SkillReview;
      }
      case 'history': return skills.history(request.key, request.versionId);
      // Registered on its own as skill.export, because saving the file needs the caller.
      case 'export': throw new Error('Skill export runs as skill.export.');
      default: await changeSkill({ request, skills, learning }); changed();
    }
  };
}

type Mutation = Extract<ReturnType<typeof skillRequest.parse>, { action: 'accept' | 'reject' | 'rollback' | 'archive' | 'restore' }>;

async function changeSkill({ request, skills, learning }: {
  request: Mutation; skills: Skills; learning: Pick<Learning, 'accept' | 'reject'>;
}) {
  if (request.action === 'accept') return learning.accept(request.id);
  if (request.action === 'reject') return learning.reject(request.id);
  if (request.action === 'rollback') return skills.rollback(request);
  if ('key' in request) skills.archive(request.key, request.expectedVersionId, request.action === 'archive');
}
