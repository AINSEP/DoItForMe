import { CommandRefusal } from '@difm/commands';
import { redactUserText, skillExportRequest } from '@difm/contracts';
import { zipFolderFiles } from '@jini-ai/agent-plugins/folder-zip';
import { jsonOutput, command, type CommandCaller, type DesktopRegistry } from '../commands.ts';
import { isLearnedSkill } from '../../adapters/plugins/learned-skill-files.ts';
import type { SkillLearningStore } from '../../adapters/plugins/skill-learning-store.ts';

export type SaveSharedSkill = (input: { name: string; bytes: Uint8Array }, caller: CommandCaller) =>
  Promise<{ name: string; reference: string; page: string }>;

// The command ID fixes the action, so the assistant passes the key alone.
const skillExport = skillExportRequest.extend({ action: skillExportRequest.shape.action.default('export'),
  key: skillExportRequest.shape.key.describe('Skill key from skill.list, such as "learned:weekly-review".') });

/**
 * A shared skill is an ordinary agent plugin ZIP (plugin.json plus skills/NAME/SKILL.md), so other tools can read
 * the SKILL.md and a teammate adds it with "Add a skill", which shows the files and asks before installing.
 */
export async function sharedSkillArchive({ name, version, content }: { name: string; version: number; content: string }) {
  const id = `shared-${name}`.slice(0, 64).replace(/-+$/u, '');
  const manifest = { $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: id,
    // A later export of the same skill installs as an update; an older one is refused as a downgrade.
    version: `1.0.${version}`, description: `Shared skill: ${name}`, extensions: { difm: { displayName: name } } };
  // The first path segment is the picked folder's own name, which the encoder drops.
  const file = await zipFolderFiles({ files: [
    new File([JSON.stringify(manifest, null, 2)], `${name}/plugin.json`),
    new File([content], `${name}/skills/${name}/SKILL.md`),
  ], maxBytes: 1024 * 1024 });
  return new Uint8Array(await file.arrayBuffer());
}

function readShareable(skills: SkillLearningStore, key: string) {
  const head = skills.head(key);
  if (!head) throw new CommandRefusal('INPUT', 'This skill has no saved version to share. Use a key from skill.list.');
  if (!isLearnedSkill(key)) throw new CommandRefusal('INPUT', 'Only skills made from your chats can be shared as a file.');
  const content = skills.read(head);
  // Never quote what was found: the refusal reaches the chat and logs.
  if (redactUserText({ text: content }).secretRedacted) {
    throw new CommandRefusal('INPUT', 'This skill seems to contain a password, key or token, so no file was made. Roll it back to a version without it, or ask the assistant to save a new skill without it.');
  }
  return { name: head.name, version: head.version, content };
}

export function registerSkillExport({ registry, skills, save }: {
  registry: DesktopRegistry; skills: SkillLearningStore; save: SaveSharedSkill;
}) {
  registry.register(command({ output: jsonOutput, id: 'skill.export', input: skillExport, risk: 'local-reversible',
    description: 'Save a skill made from chat as a .skill.zip file in Library, ready to give to a teammate.\nUse when: the user wants to share or send a saved or learned skill (a workflow) to someone else.\nDon\'t use when: keeping a skill for this user only — skill.create already saved it; or adding a file someone shared — the user adds it with "Add a skill" on the Skills page and reviews it there.\nArguments: key (from skill.list, such as "learned:weekly-review").\nReturns: {name, reference, page} of the Library file; "Save a copy" in Library puts it on the computer.\nSide effects: Adds one file to Library. Nothing is sent anywhere.\nFails when: The key is unknown, the skill came from a plugin, or its text seems to contain a password, key or token (INPUT).\nKeywords: share skill, export skill, send workflow to teammate.\nExamples: "Share my weekly-review skill with Sam"; "Export that skill as a file".',
    apply: async ({ key }, caller) => {
      const { name, ...skill } = readShareable(skills, key);
      return save({ name: `${name}.skill.zip`, bytes: await sharedSkillArchive({ name, ...skill }) }, caller);
    } }));
}
