import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { SkillCapability, SkillFinding } from '@difm/contracts';
import type { SourceSkill } from './frontmatter.ts';
import { formatSkill } from './frontmatter.ts';
import type { ImportedSourceSkill } from './source.ts';

export type ImportedSkill = {
  source: string; name: string; capabilities: SkillCapability[]; grants: SkillCapability[];
  findings?: SkillFinding[];
  prerequisites: SourceSkill['prerequisites']; platforms: string[];
};

export function importedId({ source, skill }: { source: string; skill: string }) {
  const id = `skill-${source}-${skill}`;
  if (id.length > 80) throw new Error('The skill package ID is too long.');
  return id;
}

export async function withSkillPackage<T>({ source, title, selected, work }: {
  source: string; title: string; selected: ImportedSourceSkill; work: (sourceDir: string) => Promise<T>;
}) {
  const { skill, body, capabilities, row, notices } = selected;
  const directory = await mkdtemp(path.join(tmpdir(), 'difm-skill-'));
  const manifest = {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: importedId({ source, skill: skill.name }), version: /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/u.test(skill.version) ? skill.version : '1.0.0',
    description: skill.description, keywords: skill.tags,
    extensions: { difm: {
      displayName: `${title} · ${skill.name}`,
      toolKeywords: Object.fromEntries(['plugin.readFile', 'skill.search', ...row.toolIds].map((id) => [id, [skill.name, ...skill.tags]])),
    } },
  };
  try {
    const destination = path.join(directory, 'skills', skill.name);
    await mkdir(destination, { recursive: true });
    await Promise.all([
      writeFile(path.join(directory, 'plugin.json'), JSON.stringify(manifest)),
      writeFile(path.join(destination, 'SKILL.md'), formatSkill({ skill, body, capabilities })),
      ...Object.entries(notices).filter(([, content]) => content).map(([file, content]) => writeFile(path.join(directory, file), content)),
    ]);
    return await work(directory);
  } finally { await rm(directory, { recursive: true, force: true }); }
}
