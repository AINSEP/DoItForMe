import { z } from 'zod';

const groupId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/u);
const groupName = z.string().trim().min(1).max(60).refine((name) => !/[\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(name));
const memberKey = z.string().min(1).max(600);
const members = z.array(memberKey).min(1).max(12).refine((keys) => new Set(keys).size === keys.length);
const revision = z.number().int().positive();
export const skillGroup = z.strictObject({ id: groupId, name: groupName, members, revision });
export const skillGroupSave = skillGroup.pick({ name: true, members: true }).extend({
  id: groupId.optional(), expectedRevision: revision.optional(),
}).refine(({ id, expectedRevision }) => Boolean(id) === (expectedRevision !== undefined),
  'Provide the current revision when editing a skill group.');
export const skillGroupDelete = z.strictObject({ id: groupId, expectedRevision: revision });
export const skillGroupRestore = z.strictObject({ id: z.uuid() });
export const skillGroupList = z.strictObject({
  query: z.string().trim().max(120).optional(), offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(30).optional(),
});
export const skillGroupInventory = z.strictObject({
  groups: z.array(skillGroup.extend({ memberAvailability: z.array(z.strictObject({
    key: memberKey, name: z.string(), enabled: z.boolean(), reason: z.string().optional(),
  })) })),
  nextOffset: z.number().int().nonnegative().optional(),
  skills: z.array(z.strictObject({ key: memberKey, name: z.string(), source: z.string(), enabled: z.boolean(), reason: z.string().optional() })),
});
export type SkillGroup = z.infer<typeof skillGroup>;
export type SkillGroupInventory = z.infer<typeof skillGroupInventory>;
export type SkillGroupSave = z.infer<typeof skillGroupSave>;
