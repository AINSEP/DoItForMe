import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, open, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { SkillCapability } from '../../contracts/skill-import.ts';
import { registerAction } from '../commands/actions.ts';
import type { CommandCaller, DesktopRegistry } from '../commands/service.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { checkSkill, findSkillCommand } from './compatibility.ts';
import { enabledImportedSkill } from './service.ts';

const exec = promisify(execFile);
const maxBytes = 64 * 1024;
const fileInput = z.strictObject({ path: z.string().min(1).max(2048)
  .refine((value) => path.isAbsolute(value) && !value.includes('\0'), 'Enter an absolute local path.')
  .meta({ examples: [path.resolve('/example.txt')] }) });
const terminalInput = z.strictObject({
  command: z.string().regex(/^[a-zA-Z0-9][\w.+-]{0,79}$/u), arguments: z.array(z.string().max(4096)).max(40).default([]),
});

function requireAccess(packages: PluginPackages, caller: CommandCaller, capability: SkillCapability) {
  const record = caller.skill && enabledImportedSkill(packages, caller.skill);
  if (!record || !record.importedSkill?.grants.includes(capability)) {
    throw new Error(`Select an enabled skill with ${capability} access using /skill SKILL-NAME at the start of your message.`);
  }
  const { importedSkill } = record;
  const status = checkSkill({ skill: { ...importedSkill, body: '' }, capabilities: importedSkill.capabilities, granted: true });
  if (status.status !== 'works') throw new Error(status.reasons.join(' '));
  return { revision: record.digest ?? record.root, importedSkill };
}

function cliTarget(packages: PluginPackages, caller: CommandCaller, command: string) {
  const { revision, importedSkill } = requireAccess(packages, caller, 'terminal');
  const { commands, env } = importedSkill.prerequisites;
  if (commands.length && !commands.includes(command)) throw new Error('This executable is outside the selected skill’s declared prerequisites.');
  const executable = findSkillCommand(command);
  if (!executable) throw new Error(`missing: ${command}. Install it and make it available on DIFM’s PATH.`);
  const keys = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'HOME', 'USERPROFILE', 'TMPDIR', 'TMP', 'TEMP', 'LANG', ...env];
  const environment = Object.fromEntries(keys.flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]]]));
  if (process.env['DIFM_AGENT_PATH']) environment['PATH'] = process.env['DIFM_AGENT_PATH'];
  return { revision: JSON.stringify([revision, executable]), executable, environment };
}

async function readLocal(file: string) {
  const info = await lstat(file);
  if (info.isDirectory()) {
    const entries = await readdir(file, { withFileTypes: true });
    return { entries: entries.slice(0, 250).map((entry) => ({ name: entry.name, directory: entry.isDirectory() })), truncated: entries.length > 250 };
  }
  if (!info.isFile() || info.size > maxBytes) throw new Error('Choose a regular text file under 64 KB.');
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    if (!(await handle.stat()).isFile()) throw new Error('The file changed while opening it.');
    const buffer = Buffer.alloc(maxBytes + 1);
    const { bytesRead } = await handle.read(buffer);
    if (bytesRead > maxBytes) throw new Error('Choose a regular text file under 64 KB.');
    return { content: new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead)) };
  } finally { await handle.close(); }
}

async function writeLocal(file: string, content: string) {
  const info = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
  if (info && !info.isFile()) throw new Error('Choose a regular text file.');
  const temporary = path.join(path.dirname(file), `.difm-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, { flag: 'wx', mode: info ? info.mode & 0o777 : 0o600 });
    await rename(temporary, file);
    return { path: file, bytes: Buffer.byteLength(content) };
  } finally { await rm(temporary, { force: true }); }
}

export function registerSkillAccess({ registry, packages, workDir }: { registry: DesktopRegistry; packages: PluginPackages; workDir: string }) {
  registerAction(registry, { id: 'skill.terminal', input: terminalInput, risk: 'external',
    description: 'Run a local executable with an argument list for the explicitly selected skill. Requires approval for this exact command.',
    revision: ({ command }, caller) => cliTarget(packages, caller, command).revision,
    apply: async ({ command, arguments: args }, caller) => {
      const { executable, environment } = cliTarget(packages, caller, command);
      const result = await exec(executable, args, { cwd: workDir, env: environment, signal: caller.signal, timeout: 15_000, maxBuffer: maxBytes, killSignal: 'SIGKILL', windowsHide: true })
        .catch((error: { code?: number | string; stdout?: string; stderr?: string }) => {
          if (typeof error.code !== 'number') throw new Error('The executable could not complete within its time or output limit.');
          return { code: error.code, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
        });
      return { code: 0, ...result };
    } });
  const revision = (_: unknown, caller: CommandCaller) => requireAccess(packages, caller, 'files').revision;
  registerAction(registry, { id: 'skill.fileRead', input: fileInput, risk: 'external', revision,
    description: 'Read a local UTF-8 file or list a directory for the explicitly selected skill. Requires approval for this exact path.',
    apply: ({ path: file }, caller) => { revision(null, caller); return readLocal(file); } });
  registerAction(registry, { id: 'skill.fileWrite', input: fileInput.extend({ content: z.string().refine((value) => Buffer.byteLength(value) <= maxBytes) }),
    risk: 'external', revision, description: 'Create or replace a local text file for the explicitly selected skill. Requires approval for this exact path and content.',
    apply: ({ path: file, content }, caller) => { revision(null, caller); return writeLocal(file, content); } });
}
