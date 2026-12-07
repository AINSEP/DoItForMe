import { filesystemProbeFailed } from '../failures.ts';
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const object = z.record(z.string(), z.unknown());
const text = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 4_000) : '';
const strings = (value: unknown) => Array.isArray(value) ? value.slice(0, 60).map(text).filter(Boolean) : [];

export function readText(root: string, file: string) {
  if (!root) return '';
  try {
    const parent = realpathSync(root);
    const target = realpathSync(path.join(parent, file));
    const relative = path.relative(parent, target);
    if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) return '';
    const stat = lstatSync(target);
    return stat.isFile() && stat.size <= 256 * 1024 ? readFileSync(target, 'utf8') : '';
  } catch (error) { if (filesystemProbeFailed(error)) return ''; throw error; }
}

export function manifest(root: string): Record<string, unknown> {
  const raw = readText(root, 'plugin.json');
  try { return object.safeParse(JSON.parse(raw)).data ?? {}; }
  catch (error) { if (error instanceof SyntaxError) return {}; throw error; }
}

export function directories(root: string) {
  try { return readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name).sort(); }
  catch (error) { if (filesystemProbeFailed(error)) return []; throw error; }
}

function declarations(value: Record<string, unknown>) {
  const extensions = object.safeParse(value['extensions']).data ?? {};
  return [value, ...Object.values(extensions).flatMap((entry) => {
    const result = object.safeParse(entry);
    return result.success ? [result.data] : [];
  })];
}

export function searchMetadata(value: Record<string, unknown>) {
  const fields = declarations(value);
  const tools = Object.create(null) as Record<string, string>;
  for (const field of fields) {
    const declared = object.safeParse(field['toolKeywords']).data ?? {};
    for (const [id, raw] of Object.entries(declared).slice(0, 200)) {
      const words = text(raw) || strings(raw).join(' ');
      if (words) tools[id] = [tools[id], words].filter(Boolean).join(' ');
    }
  }
  return {
    name: fields.map((entry) => text(entry['displayName'])).find(Boolean) || text(value['name']),
    version: text(value['version']),
    description: text(value['description']) || fields.map((entry) => text(entry['summary'])).find(Boolean) || '',
    keywords: strings(value['keywords']),
    tools,
    questions: fields.flatMap((entry) => [...strings(entry['exampleQuestions']), ...strings(entry['doc2query'])]),
  };
}

export function catalogSkills(root: string, installed?: readonly { name: string; file: string }[]) {
  const fileNames = installed ?? directories(path.join(root, 'skills')).map((name) => ({ name, file: `skills/${name}/SKILL.md` }));
  return fileNames.slice(0, 100).map(({ name, file }) => {
    const header = readText(root, file).match(/^---\r?\n([\s\S]*?)\r?\n---/u)?.[1] ?? '';
    const description = header.match(/^description:\s*(.+)$/mu)?.[1]?.slice(0, 600) ?? '';
    return { name, description };
  });
}

export function exampleQuestions({ name, description, skills, keywords, questions }: {
  name: string; description: string; skills: ReturnType<typeof catalogSkills>; keywords: string[]; questions: string[];
}) {
  const skillQuestions = skills.slice(0, 12).flatMap(({ name, description }) => [
    `Which plugin can help me with ${name.replaceAll('-', ' ')}?`,
    ...(description ? [`Can the assistant ${description}?`] : []),
  ]);
  return [...new Set([...questions,
    `What can I do with ${name}?`, `Which plugin can help me ${description.slice(0, 280)}?`,
    ...(keywords.length ? [`Which plugin supports ${keywords.slice(0, 8).join(', ')}?`] : []), ...skillQuestions,
  ])].slice(0, 50);
}
