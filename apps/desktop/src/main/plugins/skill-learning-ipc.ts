import { z } from 'zod';
import { jsonOutput, command } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { skillRequest, skillsChannel, type SkillInventory, type SkillReview } from '../../contracts/skills.ts';
import type { bindSkillLearning } from './skill-learning.ts';
import type { SkillLearningStore } from './skill-learning-store.ts';

export function registerSkillLearningIpc({ registry, ipcMain, assertSender, skills, learning, changed }: {
  registry: DesktopRegistry;
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  skills: SkillLearningStore; learning: ReturnType<typeof bindSkillLearning>; changed: () => void;
}) {
  const apply = async (request: z.output<typeof skillRequest>) => {
    switch (request.action) {
      case 'list': return { managed: skills.list(), proposals: skills.reviews.list() } satisfies SkillInventory;
      case 'status': return learning.status(request);
      case 'mark': return learning.mark(request);
      case 'review': {
        const { id, key, name, before, after } = skills.reviews.read(request.id);
        return { id, key, name, before, after } satisfies SkillReview;
      }
      case 'history': return skills.history(request.key, request.versionId);
      default: await changeSkill({ request, skills, learning }); changed();
    }
  };
  for (const input of skillRequest.options) {
    const action = input.shape.action;
    for (const id of action instanceof z.ZodEnum ? action.options : [action.value]) {
      registry.register(command({ output: jsonOutput, id: 'skill.' + id, description: 'Manage reviewed skills and their version history.', input,
        risk: ['list', 'status', 'review', 'history'].includes(id) ? 'read' : 'local-reversible', uiOnly: true, apply }));
    }
  }
  ipcMain.handle(skillsChannel, (event, value: unknown) => {
    assertSender({ event });
    const request = skillRequest.parse(value);
    return registry.invoke('skill.' + request.action, request, userCall());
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
