import { z } from 'zod';
import { pluginId } from './plugin-id.js';

export const skillSource = pluginId;
export const skillKey = z.strictObject({ source: skillSource, skill: pluginId });
export const skillCatalogQuery = z.strictObject({ source: skillSource, query: z.string().max(240).optional() });
export const skillCapability = z.enum(['terminal', 'files']);
export const skillEnable = skillKey.extend({ grants: z.array(skillCapability).max(2) });
export const skillFinding = z.enum(['scripts', 'network', 'sign-in', 'outside-folder', 'invisible', 'override', 'incomplete']);
export type SkillFinding = z.infer<typeof skillFinding>;
export const skillStatus = z.enum(['works', 'needs prerequisite', 'needs capability', 'unsupported']);
export const skillCatalogEntry = z.strictObject({
  skill: pluginId, name: z.string(), description: z.string(), version: z.string(), author: z.string(), license: z.string(),
  category: z.string(), tags: z.array(z.string()), status: skillStatus, reasons: z.array(z.string()),
  findings: z.array(skillFinding).optional(), capabilities: z.array(skillCapability), installed: z.boolean(), enabled: z.boolean(), bundled: z.boolean(),
});
export type SkillCatalogEntry = z.infer<typeof skillCatalogEntry>;
export type SkillCapability = z.infer<typeof skillCapability>;
export const SKILL_CHANNELS = {
  catalog: 'difm:skills:catalog', import: 'difm:skills:import', enable: 'difm:skills:enable',
} as const;
