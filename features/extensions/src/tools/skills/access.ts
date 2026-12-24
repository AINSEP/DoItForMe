import { revisionBinding } from '@difm/commands';
import path from 'node:path';
import { z } from 'zod';
import { skillAccessBytes as maxBytes, type SkillAccess } from '../../core/skill-access.ts';
import { jsonOutput, command, type CommandCaller, type DesktopRegistry } from '../commands.ts';

const terminalInput = z.strictObject({
  command: z.string().regex(/^[a-zA-Z0-9][\w.+-]{0,79}$/u), arguments: z.array(z.string().max(4096)).max(40).default([]),
});

function registerTerminal(registry: DesktopRegistry, access: SkillAccess) {
  registry.register(command({ output: jsonOutput, id: 'skill.terminal', input: terminalInput, risk: 'external',
    description: 'Run a declared local executable with an argument list on behalf of the explicitly selected skill.\nUse when: Executing a CLI command declared in the selected skill’s prerequisites after the user invoked the skill with /skill SKILL-NAME and granted terminal access.\nDon\'t use when: Reading or writing local files directly — use skill.fileRead or skill.fileWrite instead; calling a remote MCP integration tool — use integration.call instead.\nArguments: command (required executable name matching ^[a-zA-Z0-9][\\w.+-]{0,79}$ declared in the selected skill’s prerequisites.commands), arguments (optional string array, up to 40 items of max 4,096 chars each; defaults to []).\nReturns: Object { code, stdout, stderr } where code is the process exit code (0 on success, non-zero numeric exit code if the command exited with an error).\nSide effects: Spawns the local executable in workDir with a 15-second timeout and 64 KB output limit. Requires owner approval for this exact command and arguments (external risk with revision-bound consent).\nFails when: Throws CommandRefusal with code INPUT if no enabled skill with terminal grant is selected, prerequisites fail, the executable is undeclared or missing on PATH, or arguments are invalid; CHANGED if skill/executable changed during approval; CommandApprovalError if declined/cancelled; Error on timeout/output-limit failure; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: run skill command, execute local cli, skill terminal tool. Examples: "Run the git command declared by this skill"; "Execute the skill’s CLI tool with these arguments".',
    approvalBinding: revisionBinding('1', 'skill.terminal', terminalInput, ({ command }, caller) => access.terminalRevision(caller, command)),
    apply: ({ command, arguments: args }, caller) => access.terminal(caller, command, args) }));
}

function registerFiles(registry: DesktopRegistry, files: ReturnType<SkillAccess['files']>) {
  const fileInput = z.strictObject({ path: z.string().min(1).max(2048)
    .refine(files.isLocalPath, 'Enter an absolute local path.')
    .meta({ examples: [path.resolve('/example.txt')] }) });
  const revision = ({ path: file }: { path: string }, caller: CommandCaller) => files.revision(file, caller);
  registry.register(command({ output: jsonOutput, id: 'skill.fileRead', input: fileInput, risk: 'external', approvalBinding: revisionBinding('1', 'skill.fileRead', fileInput, revision),
    description: 'Read a local UTF-8 text file (under 64 KB) or list a local directory for the explicitly selected skill.\nUse when: Inspecting local text files or directory entries permitted by the file policy when an enabled skill with files access is explicitly selected via /skill SKILL-NAME.\nDon\'t use when: Creating or overwriting a local file — use skill.fileWrite instead; reading Library attachments — use library tools instead; reading an installed plugin file — use plugin.readFile instead.\nArguments: path (required absolute local path, 1–2048 chars).\nReturns: For a regular UTF-8 file, { content }; for a directory, { entries: [{ name, directory }], truncated } (up to 250 visible entries).\nSide effects: None on the filesystem (read-only access), but requires owner approval for this exact path (external risk with revision-bound consent).\nFails when: Throws CommandRefusal with code INPUT if no enabled skill with files grant is selected or path is invalid; CHANGED if the skill or file target changed during approval; CommandApprovalError if declined/cancelled; SkillFileError/fileFailure if the file is binary, non-UTF-8, over 64 KB, disallowed by file policy, or changed while opening; or UNAVAILABLE if disabled.\nKeywords: read local file, list local folder, skill file read. Examples: "Read this local text file for the selected skill"; "List the files inside my local project folder".',
    apply: ({ path: file }, caller) => files.read(file, caller) }));
  registry.register(command({ output: jsonOutput, id: 'skill.fileWrite', input: fileInput.extend({ content: z.string().refine((value) => Buffer.byteLength(value) <= maxBytes) }),
    risk: 'external', approvalBinding: revisionBinding('1', 'skill.fileWrite', fileInput.extend({ content: z.string().refine((value) => Buffer.byteLength(value) <= maxBytes) }), revision), description: 'Create or atomically replace a local UTF-8 text file (up to 64 KB) for the explicitly selected skill.\nUse when: Writing or updating a local text file permitted by the file policy when an enabled skill with files access is explicitly selected via /skill SKILL-NAME.\nDon\'t use when: Reading a local file or listing a folder — use skill.fileRead instead; saving a note or Library document — use note or library tools instead.\nArguments: path (required absolute local path, 1–2048 chars), content (required UTF-8 text up to 64 KB).\nReturns: Object { path, bytes } with the UTF-8 byte length written.\nSide effects: Writes a temporary file in the parent directory and atomically renames it over path. Requires owner approval for this exact path and content (external risk with revision-bound consent).\nFails when: Throws CommandRefusal with code INPUT if no enabled skill with files grant is selected, path is not an absolute local path, or content exceeds 64 KB; CHANGED if the skill or target changed during approval; CommandApprovalError if declined/cancelled; SkillFileError/fileFailure if path is not a regular file or violates file policy; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: write local file, save text file, skill file write. Examples: "Save this output to a local text file using the skill"; "Write the generated config file to disk".',
    apply: ({ path: file, content }, caller) => files.write(file, content, caller) }));
}

export function registerSkillAccess({ registry, access }: { registry: DesktopRegistry; access: SkillAccess }) {
  registerTerminal(registry, access);
  registerFiles(registry, access.files());
}
