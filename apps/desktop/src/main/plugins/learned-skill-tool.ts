import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { jsonOutput, command } from '../commands/actions.ts';
import type { DesktopRegistry } from '../commands/service.ts';
import { isLearnedSkill, skillSlug } from './learned-skill-files.ts';
import type { SkillLearningStore } from './skill-learning-store.ts';

export const learnedSkillToolId = 'read_learned_skill';
export const installedSkillToolId = 'read_installed_plugin';

export function registerLearnedSkillList(registry: DesktopRegistry, skills: SkillLearningStore) {
  registry.register(command({ output: jsonOutput, id: 'skill.learned', description: 'List user-approved skills saved from chat, with their exact name, version and enabled state, including archived skills. Use skill.read with the name to read an enabled one. Use the name as job.input.skill to attach it to a schedule.',
    input: z.strictObject({ query: z.string().trim().max(80).optional() }), risk: 'read',
    apply: ({ query = '' }) => skills.list().filter(({ key, name }) => isLearnedSkill(key) && name.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 50).map(({ key, name, version, archived }) => ({ key, name, version, enabled: !archived })) }));
}

export function describeLearnedSkills({ skills }: { skills?: SkillLearningStore }) {
  const names = skills?.list().filter(({ key, archived }) => isLearnedSkill(key) && !archived).slice(0, 30).map(({ name }) => name);
  return names?.length ? ` User-approved skills: ${names.join(', ')}. Use skill.learned to check names and enabled status, and skill.read to read one by name.` : '';
}

export function buildLearnedSkillTool({ skills }: { skills: SkillLearningStore }): ToolRegistration {
  const schema = z.strictObject({ name: z.string().max(80).regex(skillSlug) });
  return {
    descriptor: { id: learnedSkillToolId, description: 'Read a user-approved skill by name.', inputSchema: z.toJSONSchema(schema), readOnly: true },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run }) => {
      const { name } = schema.parse(input);
      const key = `learned:${name}`;
      const head = skills.head(key);
      if (!head || head.archived) throw new ToolInputError({ message: 'This skill is unavailable.' });
      const content = skills.read(head);
      skills.usage.used({ key, runId: run.id });
      return { name, content };
    },
  };
}
