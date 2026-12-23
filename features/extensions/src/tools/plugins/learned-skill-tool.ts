import { chatRun, command, jsonOutput } from '../commands.ts';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import type { DesktopRegistry } from '../commands.ts';
import { isLearnedSkill, skillSlug } from '../../adapters/plugins/learned-skill-files.ts';
import type { SkillLearningStore } from '../../adapters/plugins/skill-learning-store.ts';

export const learnedSkillToolId = 'read_learned_skill';
export const installedSkillToolId = 'read_installed_plugin';

export function registerLearnedSkillList(registry: DesktopRegistry, skills: SkillLearningStore) {
  registry.register(command({ output: jsonOutput, id: 'skill.learned', description: 'List user-approved skills saved from chat with their exact name, version, and enabled state (including archived skills).\nUse when: Finding saved learned skill names before reading one with skill.read or attaching a skill name as job.input.skill on a schedule.\nDon\'t use when: Reading the full instructions of a known skill — use skill.read instead; searching installed plugin packages — use plugin.list or plugin.searchLocal instead.\nArguments: query (optional trimmed substring up to 80 chars to filter by skill name; returns up to 50 matches).\nReturns: Array of objects { key, name, version, enabled }.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid query, or UNAVAILABLE if disabled.\nKeywords: list learned skills, saved chat workflows, custom skills. Examples: "List my saved user-approved skills"; "Find the name of my weekly review skill".',
    input: z.strictObject({ query: z.string().trim().max(80).optional() }), risk: 'read',
    apply: ({ query = '' }) => skills.list().filter(({ key, name }) => isLearnedSkill(key) && name.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 50).map(({ key, name, version, archived }) => ({ key, name, version, enabled: !archived })) }));
}

const skillInventoryCharacters = 1_300;
const skillInventoryPrefix = ' Current user-approved skills: ';
const skillInventoryFollowup = '. This list supersedes earlier turns. Use skill.learned to check names and enabled status, and skill.read to read one by name.';

export function describeLearnedSkills({ skills }: { skills?: SkillLearningStore }) {
  if (!skills) return '';
  const names: string[] = [];
  let remaining = skillInventoryCharacters - skillInventoryPrefix.length - skillInventoryFollowup.length;
  for (const { name, key, archived } of skills.list()) {
    if (archived || !isLearnedSkill(key)) continue;
    const length = name.length + (names.length ? 2 : 0);
    if (length > remaining || names.length === 30) break;
    remaining -= length;
    names.push(name);
  }
  return skillInventoryPrefix + (names.join(', ') || 'none') + skillInventoryFollowup;
}

export function buildLearnedSkillTool({ skills }: { skills: SkillLearningStore }) {
  const schema = z.strictObject({ name: z.string().max(80).regex(skillSlug) });
  return command({
    id: 'skill.read', description: 'Read the full text of one enabled user-approved skill by its exact slug name.\nUse when: Loading the instructions of an enabled learned skill whose name was found via skill.learned or the chat’s approved skills list.\nDon\'t use when: Listing available learned skills or checking enabled status — use skill.learned instead; reading a file from an installed plugin package — use plugin.readFile instead.\nArguments: name (required skill slug up to 80 chars matching skillSlug, obtainable from skill.learned).\nReturns: Object { name, content } with the skill’s full text.\nSide effects: Records a skill usage entry for the current runId in the skill learning store; does not modify skill content.\nFails when: Throws ToolInputError if the skill does not exist or is archived; CommandRefusal with code INPUT on invalid name or missing chat run; or UNAVAILABLE if disabled.\nKeywords: read skill instructions, load saved workflow, open learned skill. Examples: "Read my weekly-review skill"; "Load the instructions for that saved skill".', input: schema, risk: 'read', output: jsonOutput,
    apply: ({ name }, caller) => {
      const { runId } = chatRun(caller);
      const key = `learned:${name}`;
      const head = skills.head(key);
      if (!head || head.archived) throw new ToolInputError({ message: 'This skill is unavailable.' });
      const content = skills.read(head);
      skills.usage.used({ key, runId });
      return { name, content };
    },
  });
}
