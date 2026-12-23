import { z } from 'zod';

const groupId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/u);
const groupName = z.string().trim().min(1).max(60).refine((name) => !/[\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(name));
const memberKey = z.string().min(1).max(600);
const members = z.array(memberKey).min(1).max(12).refine((keys) => new Set(keys).size === keys.length);
export const skillGroup = z.strictObject({ id: groupId, name: groupName, members });
export const skillGroupSave = skillGroup.omit({ id: true }).extend({ id: groupId.optional() });
export const skillGroupDelete = skillGroup.pick({ id: true });
export const skillGroupList = z.strictObject({
  query: z.string().trim().max(120).optional(), offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(30).optional(),
});
export const skillGroupInventory = z.strictObject({
  groups: z.array(skillGroup),
  nextOffset: z.number().int().nonnegative().optional(),
  skills: z.array(z.strictObject({ key: memberKey, name: z.string(), source: z.string(), enabled: z.boolean() })),
});
export type SkillGroup = z.infer<typeof skillGroup>;
export type SkillGroupInventory = z.infer<typeof skillGroupInventory>;
export type SkillGroupSave = z.infer<typeof skillGroupSave>;
