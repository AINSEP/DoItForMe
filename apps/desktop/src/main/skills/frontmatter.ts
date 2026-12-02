import { parse, stringify } from 'yaml';
import { z } from 'zod';
import { pluginId } from '../../contracts/plugins.ts';
import type { SkillCapability } from '../../contracts/skill-import.ts';

const strings = z.array(z.string().trim().min(1).max(240)).max(100);
const command = z.string().regex(/^[a-zA-Z0-9][\w.+-]{0,79}$/u);
const env = z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/u);
const prerequisites = z.object({ commands: z.array(command).max(30).default([]), env: z.array(env).max(30).default([]) });
const frontmatter = z.object({
  name: pluginId, description: z.string().trim().min(1).max(600),
  version: z.union([z.string(), z.number()]).transform(String).default('0.0.0'),
  author: z.string().max(240).default(''), license: z.string().max(240).default(''),
  platforms: strings.default([]), prerequisites: prerequisites.default({ commands: [], env: [] }),
  metadata: z.record(z.string(), z.unknown()).default({}), tags: strings.default([]),
  category: z.string().max(100).default(''),
});

type Mapper = (metadata: Record<string, unknown>) => { tags?: string[]; category?: string };
const taxonomy = z.object({ tags: strings.optional(), category: z.string().max(100).optional() });
const mappers = new Map<string, Mapper>([['hermes', (metadata) => taxonomy.parse(metadata['hermes'] ?? {})]]);

export function parseSkillDocument({ text, source }: { text: string; source: string }) {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u.exec(text);
  if (!match || !match[1]) throw new Error('SKILL.md requires YAML frontmatter.');
  const parsed = frontmatter.parse(parse(match[1], { maxAliasCount: 0 }));
  const mapped = mappers.get(source)?.(parsed.metadata);
  return { ...parsed, tags: mapped?.tags ?? parsed.tags, category: mapped?.category ?? parsed.category, body: text.slice(match[0].length).trim() };
}

export type SourceSkill = ReturnType<typeof parseSkillDocument>;

export function formatSkill({ skill, body, capabilities }: { skill: SourceSkill; body: string; capabilities: SkillCapability[] }) {
  const { name, description, version, author, license, platforms, prerequisites, tags, category } = skill;
  return `---\n${stringify({ name, description, version, author, license, platforms, prerequisites,
    metadata: { difm: { tags, category, capabilities } } }).trimEnd()}\n---\n\n${body.trim()}\n`;
}
