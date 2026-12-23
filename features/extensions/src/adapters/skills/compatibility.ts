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

function commandHint(skill: Pick<SourceSkill, 'body'>, command: string) {
  const install = skill.body.split(/\r?\n/u)
    .map((line) => /(?:^|[` ]+)((?:brew|pipx?|uv tool|cargo|npm) install [^\x60\r\n]+)(?:`|$)/u.exec(line)?.[1])
    .find((line) => line && line.split(/[\s/]+/u).includes(command));
  return install ?? `Install ${command} and make it available on Do It For Me’s PATH`;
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
    ...prerequisites.commands.filter((name) => !findSkillCommand(name)).map((name) => `missing: ${name}. ${commandHint(skill, name)}.`),
    ...prerequisites.env.filter((name) => !process.env[name]?.trim()).map((name) => `missing: ${name}. Set it in the environment that launches Do It For Me.`),
  ];
  if (missing.length) return { status: 'needs prerequisite', reasons: missing };
  return capabilities.length && !granted
    ? { status: 'needs capability', reasons: [`Grant ${capabilities.join(' and ')} access to enable this skill.`] }
    : { status: 'works', reasons: [] };
}
