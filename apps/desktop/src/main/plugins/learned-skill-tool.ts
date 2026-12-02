import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { isLearnedSkill, skillSlug } from './learned-skill-files.ts';
import type { SkillLearningStore } from './skill-learning-store.ts';

export const learnedSkillToolId = 'read_learned_skill';
export const installedSkillToolId = 'read_installed_plugin';

export function describeLearnedSkills({ skills }: { skills?: SkillLearningStore }) {
  const names = skills?.list().filter(({ key, archived }) => isLearnedSkill(key) && !archived).slice(0, 30).map(({ name }) => name);
  return names?.length ? ` User-approved skills: ${names.join(', ')}. Use ${learnedSkillToolId} to read a relevant skill.` : '';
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
