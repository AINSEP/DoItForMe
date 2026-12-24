import { CommandRefusal } from '@difm/commands';
import { execFile } from 'node:child_process';
import { constants, lstatSync, realpathSync, renameSync, statSync, type Stats } from 'node:fs';
import { open, readdir, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import type { SkillCapability } from '@difm/contracts';
import { skillAccessBytes as maxBytes, type SkillAccess, type SkillAccessCaller } from '../../core/skill-access.ts';
import { describeFailure } from '../../core/tool-failure.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { checkSkill, findSkillCommand } from './compatibility.ts';
import { bindSkillFilePolicy, fileFailure, fileIdentity, isLocalPath, sameFile, SkillFileError, type SkillFileTarget } from './file-policy.ts';
import { enabledImportedSkill } from './service.ts';

const exec = promisify(execFile);

function requireAccess(packages: PluginPackages, caller: SkillAccessCaller, capability: SkillCapability) {
  const record = caller.skill && enabledImportedSkill(packages, caller.skill);
  if (!record || !record.importedSkill?.grants.includes(capability)) {
    throw new CommandRefusal('INPUT', `Select an enabled skill with ${capability} access using /skill SKILL-NAME at the start of your message.`);
  }
  const { importedSkill } = record;
  const status = checkSkill({ skill: { ...importedSkill, body: '' }, capabilities: importedSkill.capabilities, granted: true });
  if (status.status !== 'works') throw new CommandRefusal('INPUT', status.reasons.join(' '));
  return { revision: record.digest ?? record.root, importedSkill };
}

function cliTarget(packages: PluginPackages, caller: SkillAccessCaller, command: string) {
  const { revision, importedSkill } = requireAccess(packages, caller, 'terminal');
  const { commands, env } = importedSkill.prerequisites;
  if (!commands.includes(command)) {
    throw new CommandRefusal('INPUT', `The executable ${command} is outside the selected skill’s declared prerequisites. Use a declared executable.`);
  }
  const executable = findSkillCommand(command);
  if (!executable) throw new CommandRefusal('INPUT', `missing: ${command}. Install it and make it available on Do It For Me’s PATH.`);
  const keys = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'HOME', 'USERPROFILE', 'TMPDIR', 'TMP', 'TEMP', 'LANG', ...env];
  const environment = Object.fromEntries(keys.flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]]]));
  if (process.env['DIFM_AGENT_PATH']) environment['PATH'] = process.env['DIFM_AGENT_PATH'];
  return { revision: JSON.stringify([revision, executable, executableRevision(executable)]), executable, environment };
}

function executableRevision(executable: string) {
  try {
    const resolved = realpathSync.native(executable);
    const info = statSync(resolved);
    if (info.isFile()) return [resolved, fileIdentity(info), info.ctimeMs];
  } catch (error) { throw describeFailure(error, 'The declared executable is no longer available.'); }
  throw new CommandRefusal('INPUT', 'The declared executable is no longer available.');
}

type FilePolicy = ReturnType<typeof bindSkillFilePolicy>;

async function listLocal({ file }: SkillFileTarget, policy: FilePolicy, recheck: () => void) {
  const entries = await readdir(file, { withFileTypes: true });
  recheck();
  const visible = entries.filter((entry) => policy.visible({ file: path.join(file, entry.name), link: entry.isSymbolicLink() }));
  return { entries: visible.slice(0, 250).map((entry) => ({ name: entry.name, directory: entry.isDirectory() })), truncated: visible.length > 250 };
}

function requireTextFile(info: Stats | undefined) {
  if (!info?.isFile() || info.size > maxBytes) throw new SkillFileError('Choose a regular text file under 64 KB.');
}

function requireSameOpenedFile(expected: Stats | undefined, opened: Stats) {
  if (!opened.isFile() || opened.nlink !== 1 || !sameFile(expected, opened)) throw new SkillFileError('The file changed while opening it.');
}

function decodeText(buffer: Buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch (error) { if (error instanceof TypeError) throw new SkillFileError('Choose a UTF-8 text file.', { cause: error }); throw error; }
}

async function readLocal(target: SkillFileTarget, policy: FilePolicy, recheck: () => void) {
  const { file, info } = target;
  if (info?.isDirectory()) return listLocal(target, policy, recheck);
  requireTextFile(info);
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    requireSameOpenedFile(info, await handle.stat());
    recheck();
    const buffer = Buffer.alloc(maxBytes + 1);
    const { bytesRead } = await handle.read(buffer);
    if (bytesRead > maxBytes) throw new SkillFileError('Choose a regular text file under 64 KB.');
    return { content: decodeText(buffer.subarray(0, bytesRead)) };
  } finally { await handle.close(); }
}

async function writeLocal({ file, info, parent, parentInfo }: SkillFileTarget, content: string, recheck: () => void) {
  if (info && !info.isFile()) throw new SkillFileError('Choose a regular text file.');
  const temporary = path.join(parent, `.difm-${randomUUID()}.tmp`);
  const handle = await open(temporary, 'wx', info ? info.mode & 0o777 : 0o600);
  let renamed = false;
  try {
    try {
      recheck();
      await handle.writeFile(content);
    } finally { await handle.close(); }
    recheck();
    renameSync(temporary, file);
    renamed = true;
    return { bytes: Buffer.byteLength(content) };
  } finally {
    if (!renamed && sameFile(parentInfo, lstatSync(parent, { throwIfNoEntry: false }))) await rm(temporary, { force: true });
  }
}

async function runTerminal({ packages, caller, command, args, workDir }: {
  packages: PluginPackages; caller: SkillAccessCaller; command: string; args: string[]; workDir: string;
}) {
  const { executable, environment } = cliTarget(packages, caller, command);
  const result = await exec(executable, args, { cwd: workDir, env: environment, signal: caller.signal, timeout: 15_000, maxBuffer: maxBytes, killSignal: 'SIGKILL', windowsHide: true })
    .catch((error: { code?: number | string; stdout?: string; stderr?: string }) => {
      if (typeof error.code !== 'number') throw describeFailure(error, 'The executable could not complete within its time or output limit.');
      return { code: error.code, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
    });
  return { code: 0, ...result };
}

function fileAccess(packages: PluginPackages, userData: string): ReturnType<SkillAccess['files']> {
  const policy = bindSkillFilePolicy(userData);
  const apply = async <T>(file: string, caller: SkillAccessCaller, action: (target: SkillFileTarget, recheck: () => void) => Promise<T>) => {
    requireAccess(packages, caller, 'files');
    const target = policy.resolve(file);
    const recheck = () => {
      if (policy.resolve(file).revision !== target.revision) throw new SkillFileError('The file or folder changed. Review a new request.');
    };
    try { return await action(target, recheck); }
    catch (error) { return fileFailure(error); }
  };
  return {
    isLocalPath,
    revision: (file, caller) => JSON.stringify([requireAccess(packages, caller, 'files').revision, policy.resolve(file).revision]),
    read: (file, caller) => apply(file, caller, (target, recheck) => readLocal(target, policy, recheck)),
    write: (file, content, caller) => apply(file, caller, async (target, recheck) => ({ path: file, ...await writeLocal(target, content, recheck) })),
  };
}

export function bindSkillAccess({ packages, userData, workDir }: { packages: PluginPackages; userData: string; workDir: string }): SkillAccess {
  return {
    terminalRevision: (caller, command) => cliTarget(packages, caller, command).revision,
    terminal: (caller, command, args) => runTerminal({ packages, caller, command, args, workDir }),
    files: () => fileAccess(packages, userData),
  };
}
