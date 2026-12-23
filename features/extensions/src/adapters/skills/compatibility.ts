import { skillGroupText as copy } from '../../core/skills-i18n.ts';
import type { ImportedSkill } from './package.ts';
import { filesystemProbeFailed } from '../failures.ts';
import { constants, statSync, accessSync } from 'node:fs';
import path from 'node:path';
import type { SkillCapability, SkillCatalogEntry } from '@difm/contracts';
import type { SourceSkill } from './frontmatter.ts';

const aliases: Record<string, string> = { darwin: 'macos', win32: 'windows', mac: 'macos', osx: 'macos' };
const normalize = (platform: string) => aliases[platform.toLowerCase()] ?? platform.toLowerCase();

function commandSearch(env: NodeJS.ProcessEnv) {
  return (env['DIFM_AGENT_PATH'] ?? env['PATH'] ?? env['Path'] ?? '').split(path.delimiter).filter((directory) => path.isAbsolute(directory));
}

function executableExtensions(command: string) {
  return process.platform === 'win32' && !path.extname(command) ? ['.EXE', '.COM'] : [''];
}

function isExecutable(candidate: string, access: number) {
  try {
    if (!statSync(candidate).isFile()) return false;
    accessSync(candidate, access);
    return true;
  } catch (error) {
    if (!filesystemProbeFailed(error)) throw error;
    return false;
  }
}

export function findSkillCommand(command: string, env = process.env) {
  const access = process.platform === 'win32' ? constants.F_OK : constants.X_OK;
  const extensions = executableExtensions(command);
  for (const directory of commandSearch(env)) {
    for (const extension of extensions) {
      const candidate = path.join(directory, command + extension);
      if (isExecutable(candidate, access)) return candidate;
    }
  }
}

export function checkSkill({ skill, unsupported, capabilities, granted = false }: {
  skill: Pick<SourceSkill, 'platforms' | 'prerequisites' | 'body'>; unsupported?: string; capabilities: SkillCapability[]; granted?: boolean;
}): Pick<SkillCatalogEntry, 'status' | 'reasons'> {
  if (unsupported) return { status: 'unsupported', reasons: [unsupported] };
  const { platforms, prerequisites } = skill;
  if (platforms.length && !platforms.map(normalize).includes(normalize(process.platform))) {
    return { status: 'unsupported', reasons: [`Supported platforms: ${platforms.join(', ')}.`] };
  }
  const missing = [
    ...prerequisites.commands.filter((name) => !findSkillCommand(name)).map((name) => `missing: ${name}. Install it and make it available on Do It For Me’s PATH.`),
    ...prerequisites.env.filter((name) => !process.env[name]?.trim()).map((name) => `missing: ${name}. Set it in the environment that launches Do It For Me.`),
  ];
  if (missing.length) return { status: 'needs prerequisite', reasons: missing };
  return capabilities.length && !granted
    ? { status: 'needs capability', reasons: [`Grant ${capabilities.join(' and ')} access to enable this skill.`] }
    : { status: 'works', reasons: [] };
}

export function installedSkillIssue(record: { enabled: boolean; importedSkill?: ImportedSkill }, scopedTools = true) {
  if (!record.enabled) return copy.disabled;
  const skill = record.importedSkill;
  if (!skill) return undefined;
  if (skill.capabilities.some((access) => !skill.grants.includes(access))) return copy.grants;
  if (skill.capabilities.length && !scopedTools) return copy.engine;
  const result = checkSkill({ skill: { ...skill, body: '' }, capabilities: skill.capabilities, granted: true });
  return result.reasons.join(' ') || undefined;
}
