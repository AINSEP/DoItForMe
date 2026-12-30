import { z } from 'zod';

export const skillsChannel = 'difm:skills:request';
export const skillsChangedChannel = 'difm:skills:changed';

const id = z.uuid();
const key = z.string().min(1).max(600);
const reply = { runId: key, replyId: key.optional() };
export const skillExportRequest = z.strictObject({ action: z.literal('export'), key: z.string().min(1).max(600) });

export const skillRequest = z.discriminatedUnion('action', [
  skillExportRequest,
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('status'), ...reply, conversationId: key.optional() }),
  z.strictObject({ action: z.literal('mark'), ...reply, conversationId: key }),
  z.strictObject({ action: z.literal('review'), id }),
  z.strictObject({ action: z.enum(['accept', 'reject']), id }),
  z.strictObject({ action: z.literal('history'), key, versionId: id.optional() }),
  z.strictObject({ action: z.literal('rollback'), key, versionId: id, expectedVersionId: id }),
  z.strictObject({ action: z.enum(['archive', 'restore']), key, expectedVersionId: id }),
]);

export type SkillReview = { id: string; key: string; name: string; before: string | null; after: string };
export type SkillProposalSummary = Pick<SkillReview, 'id' | 'key' | 'name'> & { isNew: boolean };
export type SkillUsage = { useCount: number; lastUsedAt: number | null };
export type ManagedSkill = SkillUsage & { key: string; name: string; plugin: string; version: number; versionId: string; archived: boolean };
export type SkillVersion = { id: string; version: number; createdAt: number; restoredFrom: number | null };
export type SkillHistory = { skill: ManagedSkill; versions: SkillVersion[]; content: string };
export type SkillInventory = { managed: ManagedSkill[]; proposals: SkillProposalSummary[] };
export type SkillLearningStatus = 'reviewing' | 'proposal' | 'no-proposal' | 'failed' | 'accepted' | 'rejected';

export interface SkillsBridge {
  request: <T>(input: z.input<typeof skillRequest>) => Promise<T>;
  onChanged: (input: { listener: () => void }) => () => void;
}
