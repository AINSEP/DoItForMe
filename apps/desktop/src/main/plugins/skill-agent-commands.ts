import { z } from 'zod';
import { revisionBinding } from '@difm/commands';
import type { skillRequest } from '../../contracts/skills.ts';
import { jsonOutput, command } from '../commands/actions.ts';
import type { SkillLearningStore } from '../composition/bridges/extensions-adapters.ts';

type Option = (typeof skillRequest.options)[number];
type Request = z.output<typeof skillRequest>;
type Ports = { skills: SkillLearningStore; apply: (request: Request) => Promise<unknown> };
type Change = { key: string; expectedVersionId: string; versionId?: string };

const reads: Readonly<Record<string, string>> = {
  list: 'List saved skills with their key, current version ID, version number and archived state, plus pending skill proposals.\nUse when: finding the key and version ID of a skill before reading its history, rolling it back, archiving or restoring it.\nReturns: {managed, proposals}.\nSide effects: none.',
  review: 'Read one pending skill proposal: the current and proposed SKILL.md text.\nUse when: showing the user what a proposal from skill.list would change. Accepting or rejecting it is the user\'s choice on the Skills page.\nArguments: id (proposal ID).\nSide effects: none.',
  history: 'Read a saved skill\'s version history and the text of one version.\nUse when: finding an earlier version ID to roll back to.\nArguments: key (from skill.list), optional versionId.\nReturns: {skill, versions, content}.\nSide effects: none.',
};

const changes: Readonly<Record<string, { title: string; confirmLabel: string; description: string }>> = {
  rollback: { title: 'Roll back the skill', confirmLabel: 'Roll back',
    description: 'Roll a saved skill back to an earlier version after owner approval.\nUse when: the user wants a previous version of a skill again.\nArguments: key and expectedVersionId (current version, from skill.list), versionId (from skill.history).\nSide effects: saves the earlier text as the newest version.' },
  archive: { title: 'Archive the skill', confirmLabel: 'Archive skill',
    description: 'Archive a saved skill after owner approval, so the assistant stops using it.\nUse when: the user wants to remove or retire a skill. It can be restored.\nArguments: key and expectedVersionId (from skill.list).\nSide effects: the skill is no longer offered to the assistant.' },
  restore: { title: 'Restore the skill', confirmLabel: 'Restore skill',
    description: 'Restore an archived skill after owner approval.\nUse when: the user wants an archived skill back.\nArguments: key and expectedVersionId (from skill.list).\nSide effects: the assistant can use the skill again.' },
};

/** The skill actions the assistant shares with the Skills page; undefined for the page-only ones. */
export function agentSkillCommand({ id, option, ...ports }: { id: string; option: Option } & Ports) {
  // The command ID fixes the action, so callers may omit it and cannot swap archive for restore.
  const input = (option as z.ZodObject).extend({ action: z.literal(id).default(id) }) as unknown as z.ZodType<Request>;
  if (reads[id]) {
    return command({ id: 'skill.' + id, input, output: jsonOutput, risk: 'read', description: reads[id], apply: ports.apply });
  }
  if (changes[id]) return changeCommand({ id, input, ...ports });
  return undefined;
}

function changeCommand({ id, input, skills, apply }: { id: string; input: z.ZodType<Request> } & Ports) {
  const { title, confirmLabel, description } = changes[id]!;
  const commandId = 'skill.' + id;
  const revision = (request: Request) => skills.head((request as unknown as Change).key)?.versionId ?? 'missing';
  return command({ id: commandId, input, output: jsonOutput, description,
    risk: id === 'archive' ? 'destructive' : 'external',
    riskFor: (_, caller) => caller.actor !== 'agent' ? 'local-reversible' : id === 'archive' ? 'destructive' : 'external',
    approvalBinding: revisionBinding('1', commandId, input, revision),
    approval: (request) => {
      const { key, versionId } = request as unknown as Change;
      const target = versionId && skills.history(key, versionId).versions.find((version) => version.id === versionId);
      return { title: `${title} "${skills.head(key)?.name ?? key}"?`, confirmLabel,
        detail: target ? `Version ${target.version}` : key };
    },
    apply });
}
