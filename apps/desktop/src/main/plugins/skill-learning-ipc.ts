import { createCheckedIpc } from '../composition/transport/handle-ipc.ts';
import { z } from 'zod';
import { jsonOutput, command } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { skillRequest, skillsChannel } from '../../contracts/skills.ts';
import { bindSkillReview } from '@difm/extensions/tools';
import type { bindSkillLearning } from './skill-learning.ts';
import type { SkillLearningStore } from '../composition/bridges/extensions-adapters.ts';

export function registerSkillLearningIpc({ registry, ipcMain, assertSender, skills, learning, changed }: {
  registry: DesktopRegistry;
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  skills: SkillLearningStore; learning: ReturnType<typeof bindSkillLearning>; changed: () => void;
}) {
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  const apply = bindSkillReview({ skills, learning, changed });
  for (const input of skillRequest.options) {
    const action = input.shape.action;
    for (const id of action instanceof z.ZodEnum ? action.options : [action.value]) {
      registry.register(command({ output: jsonOutput, id: 'skill.' + id, description: 'Manage reviewed skills and their version history.', input,
        risk: ['list', 'status', 'review', 'history'].includes(id) ? 'read' : 'local-reversible', uiOnly: true, apply }));
    }
  }
  ipc.handleIpc(skillsChannel, (value) => {
    const request = skillRequest.parse(value);
    return registry.invoke('skill.' + request.action, request, userCall());
  });
}
