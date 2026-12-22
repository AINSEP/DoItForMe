import { createCheckedIpc } from '../composition/transport/handle-ipc.ts';
import { z } from 'zod';
import { jsonOutput, command } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { skillRequest, skillsChannel } from '../../contracts/skills.ts';
import { bindSkillReview } from '@difm/extensions/tools';
import type { bindSkillLearning } from './skill-learning.ts';
import type { SkillLearningStore } from '../composition/bridges/extensions-adapters.ts';

/** Also offered to the assistant, each under a literal ID so the parity check can see it. Their input omits `action`. */
const assistantActions = new Set(['history', 'archive', 'restore']);
const skillKey = z.string().min(1).max(600);
const versionId = z.uuid();

function registerAssistantSkillCommands(registry: DesktopRegistry, apply: ReturnType<typeof bindSkillReview>) {
  const change = z.strictObject({ key: skillKey, expectedVersionId: versionId });
  registry.register(command({ output: jsonOutput, id: 'skill.history', input: z.strictObject({ key: skillKey, versionId: versionId.optional() }), risk: 'read',
    description: 'Read one saved skill\'s version history and the Markdown of one version.\nUse when: checking what a skill says or said before, or getting its current versionId before skill.archive or skill.restore.\nDon\'t use when: listing saved skills, use skill.learned; loading a skill to follow it, use skill.read.\nArguments: key from skill.learned; optional versionId from an earlier history result (defaults to the current version).\nReturns: { skill, versions, content }.\nSide effects: none (read-only).\nFails when: the key or version is unavailable.\nKeywords: skill history, skill versions. Example requests: "what changed in my weekly review skill?".',
    apply: (data) => apply({ action: 'history', ...data }) }));
  registry.register(command({ output: jsonOutput, id: 'skill.archive', input: change, risk: 'local-reversible',
    description: 'Archive a saved skill so it is no longer used. Its versions are kept.\nUse when: the user asks to turn off, retire or archive a saved skill.\nDon\'t use when: turning a plugin off, use plugin.enable.\nArguments: key and expectedVersionId, both from skill.history (skill.versionId).\nReturns: { key, archived }.\nSide effects: disables the skill; skill.restore turns it back on.\nFails when: the skill changed since it was read.\nKeywords: archive skill, disable skill. Example requests: "stop using the weekly review skill".',
    apply: async (data) => {
      await apply({ action: 'archive', ...data });
      return { key: data.key, archived: true };
    } }));
  registry.register(command({ output: jsonOutput, id: 'skill.restore', input: change, risk: 'local-reversible',
    description: 'Restore an archived skill so it can be used again.\nUse when: the user asks to turn an archived saved skill back on.\nDon\'t use when: saving a new skill, use skill.create.\nArguments: key and expectedVersionId, both from skill.history (skill.versionId).\nReturns: { key, archived }.\nSide effects: enables the skill again with the same content.\nFails when: the skill changed since it was read.\nKeywords: restore skill, unarchive skill. Example requests: "turn the weekly review skill back on".',
    apply: async (data) => {
      await apply({ action: 'restore', ...data });
      return { key: data.key, archived: false };
    } }));
}

export function registerSkillLearningIpc({ registry, ipcMain, assertSender, skills, learning, changed }: {
  registry: DesktopRegistry;
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  skills: SkillLearningStore; learning: ReturnType<typeof bindSkillLearning>; changed: () => void;
}) {
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  const apply = bindSkillReview({ skills, learning, changed });
  registerAssistantSkillCommands(registry, apply);
  for (const input of skillRequest.options) {
    const action = input.shape.action;
    for (const id of action instanceof z.ZodEnum ? action.options : [action.value]) {
      if (assistantActions.has(id)) continue;
      registry.register(command({ output: jsonOutput, id: 'skill.' + id, description: 'Manage reviewed skills, learning proposals, and skill version history from the Skills UI.\nUse when: the desktop UI lists managed skills/proposals (`list`), inspects or marks learning status (`status`, `mark`), opens or decides a proposal (`review`, `accept`, `reject`), or views/restores/archives/rolls back versions (`history`, `rollback`, `archive`, `restore`).\nDon\'t use when: creating a new learned skill from chat — use skill.create instead (all `skill.<action>` IPC commands here are uiOnly).\nArguments: skillRequest object with matching `action` and its required fields (`id` UUID for review/accept/reject; `key` and `expectedVersionId`/`versionId` for history/rollback/archive/restore; `runId`/`conversationId`/`replyId` for status/mark).\nReturns: JSON result matching the action (SkillInventory for list, SkillLearningStatus for status, SkillReview for review, SkillHistory for history, or updated skill state).\nSide effects: read-only for `list`, `status`, `review`, and `history`; mutates managed skill versions, archive state, or learning proposals for write actions and publishes a Skills change event.\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid action fields or mismatched version/ID, CommandRefusal(\'BUSY\') during undo.\nKeywords: manage skills, skill version history, review skill proposals. Example requests: "list my managed skills and pending proposals"; "roll back or archive a learned skill version".', input,
        risk: ['list', 'status', 'review', 'history'].includes(id) ? 'read' : 'local-reversible', uiOnly: true, apply }));
    }
  }
  ipc.handleIpc(skillsChannel, (value) => {
    const request = skillRequest.parse(value);
    const { action, ...rest } = request;
    return registry.invoke('skill.' + action, assistantActions.has(action) ? rest : request, userCall());
  });
}
