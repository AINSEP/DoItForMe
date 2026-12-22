import { createCheckedIpc } from '../composition/transport/handle-ipc.ts';
import { z } from 'zod';
import { jsonOutput, command } from '../commands/actions.ts';
import { agentSkillCommand, isAgentSkillAction } from './skill-agent-commands.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { skillRequest, skillsChannel } from '../../contracts/skills.ts';
import { bindSkillReview } from '@difm/extensions/tools';
import type { bindSkillLearning } from './skill-learning.ts';
import type { SkillLearningStore } from '../composition/bridges/extensions-adapters.ts';

type SkillAction = (typeof skillRequest.options)[number]['shape']['action'];
const actionIds = (action: SkillAction) => action instanceof z.ZodEnum ? action.options : [action.value];

export function registerSkillLearningIpc({ registry, ipcMain, assertSender, skills, learning, changed }: {
  registry: DesktopRegistry;
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  skills: SkillLearningStore; learning: ReturnType<typeof bindSkillLearning>; changed: () => void;
}) {
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  const apply = bindSkillReview({ skills, learning, changed });
  for (const input of skillRequest.options) {
    for (const id of actionIds(input.shape.action)) {
      if (id === 'export') continue; // registerSkillExport owns it.
      if (isAgentSkillAction(id)) {
        registry.register(agentSkillCommand({ id, option: input, skills, apply }));
        continue;
      }
      registry.register(command({ output: jsonOutput, id: 'skill.' + id, description: 'Manage reviewed skills, learning proposals, and skill version history from the Skills UI.\nUse when: the desktop UI lists managed skills/proposals (`status`, `mark`) or decides a proposal (`accept`, `reject`).\nDon\'t use when: creating a new learned skill from chat — use skill.create instead (these `skill.<action>` IPC commands are uiOnly).\nArguments: skillRequest object with matching `action` and its required fields (`id` UUID for accept/reject; `runId`/`conversationId`/`replyId` for status/mark).\nReturns: JSON result matching the action (SkillLearningStatus for status or updated skill state).\nSide effects: read-only for `status`; mutates learning proposals for write actions and publishes a Skills change event.\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid action fields or a mismatched ID, CommandRefusal(\'BUSY\') during undo.\nKeywords: learning status, skill proposal decision. Example requests: "accept this proposed skill"; "reject that skill proposal".', input,
        risk: id === 'status' ? 'read' : 'local-reversible', uiOnly: true, apply }));
    }
  }
  ipc.handleIpc(skillsChannel, (value) => {
    const request = skillRequest.parse(value);
    return registry.invoke('skill.' + request.action, request, userCall());
  });
}
