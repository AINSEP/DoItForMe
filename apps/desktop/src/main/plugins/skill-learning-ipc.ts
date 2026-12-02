import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { skillRequest, skillsChannel, type SkillInventory, type SkillReview } from '../../contracts/skills.ts';
import type { bindSkillLearning } from './skill-learning.ts';
import type { SkillLearningStore } from './skill-learning-store.ts';

export function registerSkillLearningIpc({ ipcMain, assertSender, skills, learning, changed }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  skills: SkillLearningStore; learning: ReturnType<typeof bindSkillLearning>; changed: () => void;
}) {
  ipcMain.handle(skillsChannel, async (event, value: unknown) => {
    assertSender({ event });
    const request = skillRequest.parse(value);
    switch (request.action) {
      case 'list': return { managed: skills.list(), proposals: skills.reviews.list() } satisfies SkillInventory;
      case 'status': return skills.reviews.status(request.runId);
      case 'mark': return learning.mark(request);
      case 'review': {
        const { id, key, name, before, after } = skills.reviews.read(request.id);
        return { id, key, name, before, after } satisfies SkillReview;
      }
      case 'history': return skills.history(request.key, request.versionId);
      default: await changeSkill({ request, skills, learning }); changed();
    }
  });
}

type Mutation = Extract<ReturnType<typeof skillRequest.parse>, { action: 'accept' | 'reject' | 'rollback' | 'archive' | 'restore' }>;

async function changeSkill({ request, skills, learning }: {
  request: Mutation; skills: SkillLearningStore; learning: ReturnType<typeof bindSkillLearning>;
}) {
  if (request.action === 'accept') return learning.accept(request.id);
  if (request.action === 'reject') return skills.reviews.settle(request.id, 'rejected');
  if (request.action === 'rollback') return skills.rollback(request);
  if ('key' in request) skills.archive(request.key, request.expectedVersionId, request.action === 'archive');
}
