import { z } from 'zod';
import { revisionBinding, CommandRefusal, type Caller } from '@difm/commands';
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
  rollback: { approvalCopy: { title: 'Go back to this version of the skill?', summary: 'The assistant follows the chosen version again.', actionVerb: 'Roll back' }, title: 'Roll back the skill', confirmLabel: 'Roll back',
    description: 'Roll a saved skill back to an earlier version after owner approval.\nUse when: the user wants a previous version of a skill again.\nArguments: key and expectedVersionId (current version, from skill.list), versionId (from skill.history).\nSide effects: saves the earlier text as the newest version.\nKeywords: roll back skill, previous skill version. Examples: "Roll that skill back to the previous version".' },
  archive: { approvalCopy: { title: 'Archive this skill?', summary: 'The assistant stops using it. You can restore it.', actionVerb: 'Archive' }, title: 'Archive the skill', confirmLabel: 'Archive skill',
    description: 'Archive a saved skill after owner approval, so the assistant stops using it.\nUse when: the user wants to remove or retire a skill. It can be restored.\nArguments: key and expectedVersionId (from skill.list).\nSide effects: the skill is no longer offered to the assistant.\nKeywords: archive skill, retire skill. Examples: "Archive the weekly report skill".' },
  restore: { approvalCopy: { title: 'Restore this skill?', summary: 'The assistant can use it again.', actionVerb: 'Restore' }, title: 'Restore the skill', confirmLabel: 'Restore skill',
    description: 'Restore an archived skill after owner approval.\nUse when: the user wants an archived skill back.\nArguments: key and expectedVersionId (from skill.list).\nSide effects: the assistant can use the skill again.\nKeywords: restore skill, unarchive skill. Examples: "Bring back the skill I archived".' },
} as const;

const replyActions = {
  status: 'Read the skill-learning status of one completed assistant reply in the current chat: whether a skill was proposed from it.\nUse when: the user asks whether an earlier reply was saved or marked as a skill, or after skill.mark.\nDon\'t use when: listing saved skills and pending proposals — use skill.list.\nArguments: conversationId (the current chat) and runId from chat.history; optional replyId (the reply message id).\nReturns: the review status, or null when there is none.\nSide effects: none.\nFails when: conversationId is not the current chat.\nKeywords: skill learning status, marked reply, proposal progress. Examples: "Did marking that answer produce a skill?".',
  mark: 'Mark a completed assistant reply in the current chat as successful, so a skill proposal is drafted from it. The user still accepts or rejects the proposal.\nUse when: the user says an earlier answer worked and wants it remembered as a skill.\nDon\'t use when: writing a skill from scratch — use skill.create; the reply is the one you are still writing.\nArguments: conversationId (the current chat) and runId of the reply from chat.history; optional replyId.\nReturns: the review status.\nSide effects: asks the model to draft a proposal; no skill changes.\nFails when: the reply is not completed or not in the current chat.\nKeywords: mark successful, save as skill, remember this worked. Examples: "That worked, mark it as successful".',
} as const;

type ReplyAction = keyof typeof replyActions;
type ReadAction = keyof typeof reads;
type ChangeAction = keyof typeof changes;
export type AgentSkillAction = ReadAction | ChangeAction | ReplyAction;
const isRead = (id: AgentSkillAction): id is ReadAction => Object.hasOwn(reads, id);
const isReply = (id: AgentSkillAction): id is ReplyAction => Object.hasOwn(replyActions, id);

/** Whether the assistant shares this action with the Skills page; the rest are page-only. */
export const isAgentSkillAction = (id: string): id is AgentSkillAction => [reads, changes, replyActions].some((actions) => Object.hasOwn(actions, id));

// The parity check reads command IDs from their types, so the action stays a literal union here.
export function agentSkillCommand({ id, option, ...ports }: { id: AgentSkillAction; option: Option } & Ports) {
  // The command ID fixes the action, so callers may omit it and cannot swap archive for restore.
  const input = (option as z.ZodObject).extend({ action: z.literal(id).default(id) }) as unknown as z.ZodType<Request>;
  if (isRead(id)) {
    return command({ id: 'skill.' + id, input, output: jsonOutput, risk: 'read', description: reads[id], apply: ports.apply });
  }
  if (isReply(id)) return replyCommand({ id, input, ...ports });
  return changeCommand({ id, input, ...ports });
}

/** The assistant may only name replies of the chat it is answering in, as with chat.history. */
function replyCommand({ id, input, apply }: { id: ReplyAction; input: z.ZodType<Request> } & Ports) {
  return command({ id: 'skill.' + id, input, output: jsonOutput, description: replyActions[id],
    risk: id === 'status' ? 'read' : 'local-reversible',
    apply: (request: Request, caller: Caller) => {
      if (caller.actor === 'agent' && (request as { conversationId?: string }).conversationId !== caller.scope) {
        throw new CommandRefusal('INPUT', 'Only replies in the current chat are available. Pass the current conversation ID.');
      }
      return apply(request);
    } });
}

function changeCommand({ id, input, skills, apply }: { id: ChangeAction; input: z.ZodType<Request> } & Ports) {
  const { title, confirmLabel, description, approvalCopy } = changes[id];
  const revision = (request: Request) => skills.head((request as unknown as Change).key)?.versionId ?? 'missing';
  return command({ id: 'skill.' + id, input, output: jsonOutput, description, approvalCopy,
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
