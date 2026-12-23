import path from 'node:path';
import { z } from 'zod';
import { pluginId } from '@difm/contracts';
import { skillCapability } from '@difm/contracts';
import { readText } from '../plugins/search-metadata.ts';
import { parseSkillDocument } from './frontmatter.ts';
import { translateSkill } from '../../core/skills/tool-map.ts';

import { inspectSkillFolder } from './inspection.ts';

const entry = z.strictObject({
  skill: pluginId, category: z.string().max(100), bundled: pluginId.optional(),
  unsupported: z.string().min(1).max(400).optional(), capabilities: z.array(skillCapability).max(2).default([]),
  commands: z.array(z.string().regex(/^[a-zA-Z0-9][\w.+-]{0,79}$/u)).default([]),
  toolIds: z.array(z.string().regex(/^[a-zA-Z][\w.-]{0,79}$/u)).default([]),
});
const sourceCatalog = z.strictObject({ name: z.string().min(1).max(80), entries: z.array(entry).max(250) });

export function skillSourceCatalog({ bundledDir, source }: { bundledDir: string; source: string }) {
  const root = path.join(bundledDir, 'skill-sources', pluginId.parse(source));
  const text = readText(root, 'catalog.json');
  if (!text) throw new Error('This skill source is unavailable.');
  const { name, entries } = sourceCatalog.parse(JSON.parse(text));
  return { root, name, entries };
}

export function readSourceSkill({ bundledDir, source, root, row }: {
  bundledDir: string; source: string; root: string; row: z.output<typeof entry>;
}) {
  const directory = row.bundled ? path.join(bundledDir, row.bundled, 'skills', row.skill) : path.join(root, row.skill);
  const sourceText = readText(directory, 'SKILL.md');
  const skill = parseSkillDocument({ source, text: sourceText });
  if (skill.name !== row.skill) throw new Error('The skill name differs from its catalog entry.');
  skill.category ||= row.category;
  const translation = translateSkill(skill.body);
  const capabilities = [...new Set([...row.capabilities, ...translation.capabilities, ...(skill.prerequisites.commands.length ? ['terminal' as const] : [])])];
  skill.prerequisites.commands = [...new Set([...skill.prerequisites.commands, ...row.commands])];
  return { skill, sourceText, capabilities, findings: inspectSkillFolder(directory, row.bundled ? bundledDir : root), body: translation.body, row, notices: {
    'LICENSE': readText(root, 'LICENSE'), 'SKILL-LICENSE': readText(directory, 'LICENSE'),
  } };
}

export type ImportedSourceSkill = ReturnType<typeof readSourceSkill>;
