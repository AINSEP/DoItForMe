import { z } from 'zod';
import { revisionBinding } from '@difm/commands';
import type { skillRequest } from '../../contracts/skills.ts';
import { jsonOutput, command } from '../commands/actions.ts';
import type { SkillLearningStore } from '../composition/bridges/extensions-adapters.ts';

type Option = (typeof skillRequest.options)[number];
type Request = z.output<typeof skillRequest>;
type Ports = { skills: SkillLearningStore; apply: (request: Request) => Promise<unknown> };
type Change = { key: string; expectedVersionId: string; versionId?: string };

const reads = {
  list: 'List saved skills with their key, current version ID, version number and archived state, plus pending skill proposals.\nUse when: finding the key and version ID of a skill before reading its history, rolling it back, archiving or restoring it.\nReturns: {managed, proposals}.\nSide effects: none.\nKeywords: saved skills, skill proposals. Examples: "Which skills have I saved?"; "Are any skill proposals waiting for me?".',
  review: 'Read one pending skill proposal: the current and proposed SKILL.md text.\nUse when: showing the user what a proposal from skill.list would change. Accepting or rejecting it is the user\'s choice on the Skills page.\nArguments: id (proposal ID).\nSide effects: none.\nKeywords: skill proposal, proposed change. Examples: "What would that skill proposal change?".',
  history: 'Read a saved skill\'s version history and the text of one version.\nUse when: finding an earlier version ID to roll back to.\nArguments: key (from skill.list), optional versionId.\nReturns: {skill, versions, content}.\nSide effects: none.\nKeywords: skill versions, earlier skill text. Examples: "Show me the earlier versions of this skill".',
} as const;

const changes = {
  rollback: { title: 'Roll back the skill', confirmLabel: 'Roll back',
    description: 'Roll a saved skill back to an earlier version after owner approval.\nUse when: the user wants a previous version of a skill again.\nArguments: key and expectedVersionId (current version, from skill.list), versionId (from skill.history).\nSide effects: saves the earlier text as the newest version.\nKeywords: roll back skill, previous skill version. Examples: "Roll that skill back to the previous version".' },
  archive: { title: 'Archive the skill', confirmLabel: 'Archive skill',
    description: 'Archive a saved skill after owner approval, so the assistant stops using it.\nUse when: the user wants to remove or retire a skill. It can be restored.\nArguments: key and expectedVersionId (from skill.list).\nSide effects: the skill is no longer offered to the assistant.\nKeywords: archive skill, retire skill. Examples: "Archive the weekly report skill".' },
  restore: { title: 'Restore the skill', confirmLabel: 'Restore skill',
    description: 'Restore an archived skill after owner approval.\nUse when: the user wants an archived skill back.\nArguments: key and expectedVersionId (from skill.list).\nSide effects: the assistant can use the skill again.\nKeywords: restore skill, unarchive skill. Examples: "Bring back the skill I archived".' },
} as const;

type ReadAction = keyof typeof reads;
type ChangeAction = keyof typeof changes;
export type AgentSkillAction = ReadAction | ChangeAction;
const isRead = (id: AgentSkillAction): id is ReadAction => Object.hasOwn(reads, id);

/** Whether the assistant shares this action with the Skills page; the rest are page-only. */
export const isAgentSkillAction = (id: string): id is AgentSkillAction => Object.hasOwn(reads, id) || Object.hasOwn(changes, id);

// The parity check reads command IDs from their types, so the action stays a literal union here.
export function agentSkillCommand({ id, option, ...ports }: { id: AgentSkillAction; option: Option } & Ports) {
  // The command ID fixes the action, so callers may omit it and cannot swap archive for restore.
  const input = (option as z.ZodObject).extend({ action: z.literal(id).default(id) }) as unknown as z.ZodType<Request>;
  if (isRead(id)) {
    return command({ id: 'skill.' + id, input, output: jsonOutput, risk: 'read', description: reads[id], apply: ports.apply });
  }
  return changeCommand({ id, input, ...ports });
}

function changeCommand({ id, input, skills, apply }: { id: ChangeAction; input: z.ZodType<Request> } & Ports) {
  const { title, confirmLabel, description } = changes[id];
  const revision = (request: Request) => skills.head((request as unknown as Change).key)?.versionId ?? 'missing';
  return command({ id: 'skill.' + id, input, output: jsonOutput, description,
    risk: id === 'archive' ? 'destructive' : 'external',
    riskFor: (_, caller) => caller.actor !== 'agent' ? 'local-reversible' : id === 'archive' ? 'destructive' : 'external',
    approvalBinding: revisionBinding('1', 'skill.' + id, input, revision),
    approval: (request) => {
      const { key, versionId } = request as unknown as Change;
      const target = versionId && skills.history(key, versionId).versions.find((version) => version.id === versionId);
      return { title: `${title} "${skills.head(key)?.name ?? key}"?`, confirmLabel,
        detail: target ? `Version ${target.version}` : key };
    },
    apply });
}
