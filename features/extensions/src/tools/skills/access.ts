import { revisionBinding, CommandRefusal } from '@difm/commands';
import { describeFailure } from '../../adapters/failures.ts';
import { execFile } from 'node:child_process';
import { constants, lstatSync, realpathSync, renameSync, statSync, type Stats } from 'node:fs';
import { open, readdir, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { SkillCapability } from '@difm/contracts';
import { jsonOutput, command } from '../commands.ts';
import type { CommandCaller, DesktopRegistry } from '../commands.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';
import { checkSkill, findSkillCommand } from '../../adapters/skills/compatibility.ts';
import { bindSkillFilePolicy, fileFailure, fileIdentity, isLocalPath, sameFile, SkillFileError, type SkillFileTarget } from '../../adapters/skills/file-policy.ts';
import { enabledImportedSkill } from '../../adapters/skills/service.ts';

const exec = promisify(execFile);
const maxBytes = 64 * 1024;
const fileInput = z.strictObject({ path: z.string().min(1).max(2048)
  .refine(isLocalPath, 'Enter an absolute local path.')
  .meta({ examples: [path.resolve('/example.txt')] }) });
const terminalInput = z.strictObject({
  command: z.string().regex(/^[a-zA-Z0-9][\w.+-]{0,79}$/u), arguments: z.array(z.string().max(4096)).max(40).default([]),
});

function requireAccess(packages: PluginPackages, caller: CommandCaller, capability: SkillCapability) {
  const record = caller.skill && enabledImportedSkill(packages, caller.skill);
  if (!record || !record.importedSkill?.grants.includes(capability)) {
    throw new CommandRefusal('INPUT', `Select an enabled skill with ${capability} access using /skill SKILL-NAME at the start of your message.`);
  }
  const { importedSkill } = record;
  const status = checkSkill({ skill: { ...importedSkill, body: '' }, capabilities: importedSkill.capabilities, granted: true });
  if (status.status !== 'works') throw new CommandRefusal('INPUT', status.reasons.join(' '));
  return { revision: record.digest ?? record.root, importedSkill };
}

function cliTarget(packages: PluginPackages, caller: CommandCaller, command: string) {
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

function registerTerminal(registry: DesktopRegistry, packages: PluginPackages, workDir: string) {
  registry.register(command({ output: jsonOutput, id: 'skill.terminal', input: terminalInput, risk: 'external',
    description: 'Run a declared local executable with an argument list on behalf of the explicitly selected skill.\nUse when: Executing a CLI command declared in the selected skill’s prerequisites after the user invoked the skill with /skill SKILL-NAME and granted terminal access.\nDon\'t use when: Reading or writing local files directly — use skill.fileRead or skill.fileWrite instead; calling a remote MCP integration tool — use integration.call instead.\nArguments: command (required executable name matching ^[a-zA-Z0-9][\\w.+-]{0,79}$ declared in the selected skill’s prerequisites.commands), arguments (optional string array, up to 40 items of max 4,096 chars each; defaults to []).\nReturns: Object { code, stdout, stderr } where code is the process exit code (0 on success, non-zero numeric exit code if the command exited with an error).\nSide effects: Spawns the local executable in workDir with a 15-second timeout and 64 KB output limit. Requires owner approval for this exact command and arguments (external risk with revision-bound consent).\nFails when: Throws CommandRefusal with code INPUT if no enabled skill with terminal grant is selected, prerequisites fail, the executable is undeclared or missing on PATH, or arguments are invalid; CHANGED if skill/executable changed during approval; CommandApprovalError if declined/cancelled; Error on timeout/output-limit failure; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: run skill command, execute local cli, skill terminal tool. Examples: "Run the git command declared by this skill"; "Execute the skill’s CLI tool with these arguments".',
    approvalBinding: revisionBinding('1', 'skill.terminal', terminalInput, ({ command }, caller) => cliTarget(packages, caller, command).revision),
    apply: async ({ command, arguments: args }, caller) => {
      const { executable, environment } = cliTarget(packages, caller, command);
      const result = await exec(executable, args, { cwd: workDir, env: environment, signal: caller.signal, timeout: 15_000, maxBuffer: maxBytes, killSignal: 'SIGKILL', windowsHide: true })
        .catch((error: { code?: number | string; stdout?: string; stderr?: string }) => {
          if (typeof error.code !== 'number') throw describeFailure(error, 'The executable could not complete within its time or output limit.');
          return { code: error.code, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
        });
      return { code: 0, ...result };
    } }));
}

function registerFiles(registry: DesktopRegistry, packages: PluginPackages, policy: FilePolicy) {
  const revision = ({ path: file }: { path: string }, caller: CommandCaller) =>
    JSON.stringify([requireAccess(packages, caller, 'files').revision, policy.resolve(file).revision]);
  const apply = async <T>(file: string, caller: CommandCaller, action: (target: SkillFileTarget, recheck: () => void) => Promise<T>) => {
    requireAccess(packages, caller, 'files');
    const target = policy.resolve(file);
    const recheck = () => {
      if (policy.resolve(file).revision !== target.revision) throw new SkillFileError('The file or folder changed. Review a new request.');
    };
    try { return await action(target, recheck); }
    catch (error) { return fileFailure(error); }
  };
  registry.register(command({ output: jsonOutput, id: 'skill.fileRead', input: fileInput, risk: 'external', approvalBinding: revisionBinding('1', 'skill.fileRead', fileInput, revision),
    description: 'Read a local UTF-8 text file (under 64 KB) or list a local directory for the explicitly selected skill.\nUse when: Inspecting local text files or directory entries permitted by the file policy when an enabled skill with files access is explicitly selected via /skill SKILL-NAME.\nDon\'t use when: Creating or overwriting a local file — use skill.fileWrite instead; reading Library attachments — use library tools instead; reading an installed plugin file — use plugin.readFile instead.\nArguments: path (required absolute local path, 1–2048 chars).\nReturns: For a regular UTF-8 file, { content }; for a directory, { entries: [{ name, directory }], truncated } (up to 250 visible entries).\nSide effects: None on the filesystem (read-only access), but requires owner approval for this exact path (external risk with revision-bound consent).\nFails when: Throws CommandRefusal with code INPUT if no enabled skill with files grant is selected or path is invalid; CHANGED if the skill or file target changed during approval; CommandApprovalError if declined/cancelled; SkillFileError/fileFailure if the file is binary, non-UTF-8, over 64 KB, disallowed by file policy, or changed while opening; or UNAVAILABLE if disabled.\nKeywords: read local file, list local folder, skill file read. Examples: "Read this local text file for the selected skill"; "List the files inside my local project folder".',
    apply: ({ path: file }, caller) => apply(file, caller, (target, recheck) => readLocal(target, policy, recheck)) }));
  registry.register(command({ output: jsonOutput, id: 'skill.fileWrite', input: fileInput.extend({ content: z.string().refine((value) => Buffer.byteLength(value) <= maxBytes) }),
    risk: 'external', approvalBinding: revisionBinding('1', 'skill.fileWrite', fileInput.extend({ content: z.string().refine((value) => Buffer.byteLength(value) <= maxBytes) }), revision), description: 'Create or atomically replace a local UTF-8 text file (up to 64 KB) for the explicitly selected skill.\nUse when: Writing or updating a local text file permitted by the file policy when an enabled skill with files access is explicitly selected via /skill SKILL-NAME.\nDon\'t use when: Reading a local file or listing a folder — use skill.fileRead instead; saving a note or Library document — use note or library tools instead.\nArguments: path (required absolute local path, 1–2048 chars), content (required UTF-8 text up to 64 KB).\nReturns: Object { path, bytes } with the UTF-8 byte length written.\nSide effects: Writes a temporary file in the parent directory and atomically renames it over path. Requires owner approval for this exact path and content (external risk with revision-bound consent).\nFails when: Throws CommandRefusal with code INPUT if no enabled skill with files grant is selected, path is not an absolute local path, or content exceeds 64 KB; CHANGED if the skill or target changed during approval; CommandApprovalError if declined/cancelled; SkillFileError/fileFailure if path is not a regular file or violates file policy; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: write local file, save text file, skill file write. Examples: "Save this output to a local text file using the skill"; "Write the generated config file to disk".',
    apply: ({ path: file, content }, caller) => apply(file, caller, async (target, recheck) => ({ path: file, ...await writeLocal(target, content, recheck) })) }));
}

export function registerSkillAccess({ registry, packages, userData, workDir }: {
  registry: DesktopRegistry; packages: PluginPackages; userData: string; workDir: string;
}) {
  registerTerminal(registry, packages, workDir);
  registerFiles(registry, packages, bindSkillFilePolicy(userData));
}
