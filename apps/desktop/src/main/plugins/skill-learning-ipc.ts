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
      registry.register(command({ output: jsonOutput, id: 'skill.' + id, description: 'Manage reviewed skills, learning proposals, and skill version history from the Skills UI.\nUse when: the desktop UI lists managed skills/proposals (`list`), inspects or marks learning status (`status`, `mark`), opens or decides a proposal (`review`, `accept`, `reject`), or views/restores/archives/rolls back versions (`history`, `rollback`, `archive`, `restore`).\nDon\'t use when: creating a new learned skill from chat — use skill.create instead (all `skill.<action>` IPC commands here are uiOnly).\nArguments: skillRequest object with matching `action` and its required fields (`id` UUID for review/accept/reject; `key` and `expectedVersionId`/`versionId` for history/rollback/archive/restore; `runId`/`conversationId`/`replyId` for status/mark).\nReturns: JSON result matching the action (SkillInventory for list, SkillLearningStatus for status, SkillReview for review, SkillHistory for history, or updated skill state).\nSide effects: read-only for `list`, `status`, `review`, and `history`; mutates managed skill versions, archive state, or learning proposals for write actions and publishes a Skills change event.\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid action fields or mismatched version/ID, CommandRefusal(\'BUSY\') during undo.\nKeywords: manage skills, skill version history, review skill proposals. Example requests: "list my managed skills and pending proposals"; "roll back or archive a learned skill version".', input,
        risk: ['list', 'status', 'review', 'history'].includes(id) ? 'read' : 'local-reversible', uiOnly: true, apply }));
    }
  }
  ipc.handleIpc(skillsChannel, (value) => {
    const request = skillRequest.parse(value);
    return registry.invoke('skill.' + request.action, request, userCall());
  });
}
