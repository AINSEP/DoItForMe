import { revisionBinding } from '@difm/commands';
import { z } from 'zod';
import { redactSecrets } from '@difm/contracts';
import { jsonOutput, command } from '../commands.ts';
import type { DesktopRegistry } from '../commands.ts';
import { learnedPluginId, skillSlug } from '../../adapters/plugins/learned-skill-files.ts';
import type { SkillLearningStore } from '../../adapters/plugins/skill-learning-store.ts';

const skillCreate = z.strictObject({
  name: z.string().trim().min(1).max(80).regex(skillSlug, 'Use a lowercase hyphenated name such as "weekly-review".')
    .describe('Lowercase hyphenated skill name, such as "weekly-review".'),
  description: z.string().trim().min(1).max(300).describe('One sentence saying what the skill does and when to use it.'),
  instructions: z.string().trim().min(1).max(14_000)
    .describe('The reusable steps as Markdown, without YAML frontmatter. Leave out secrets, names, account details and file paths.'),
});
type SkillCreate = z.output<typeof skillCreate>;

function oneLine(text: string) {
  return text.replace(/\s+/gu, ' ').trim();
}

/** The SKILL.md the Skills page and future chats read; redacted again in case the model copied a secret. */
export function skillMarkdown({ name, description, instructions }: SkillCreate) {
  const body = instructions.replace(/^---\n[\s\S]*?\n---\n/u, '').replace(/\r\n/gu, '\n').trim();
  const text = `---\nname: ${name}\ndescription: ${JSON.stringify(oneLine(description))}\n---\n\n${body}\n`;
  return redactSecrets({ input: text });
}

/** "Create a skill from this chat": the assistant drafts it, the owner approves, and it is saved as a learned skill. */
export function registerSkillCreate({ registry, skills, changed }: {
  registry: DesktopRegistry; skills: SkillLearningStore; changed: () => void;
}) {
  const keyOf = (name: string) => `learned:${name}`;
  registry.register(command({ output: jsonOutput,
    id: 'skill.create', input: skillCreate, risk: 'external',
    riskFor: (_, caller) => caller.actor === 'agent' ? 'external' : 'local-reversible',
    description: 'Save a new reusable skill, for example when asked to "create a skill from this chat" or "make a weekly-review skill". '
      + 'Send the name, a one-line description and the Markdown instructions. The owner approves it first; then it is listed on the Skills page '
      + 'and offered in future chats. Use this instead of writing skill files.',
    approvalBinding: revisionBinding('1', 'skill.create', skillCreate, ({ name }) => skills.head(keyOf(name))?.versionId ?? 'new'),
    approval: ({ name, description, instructions }) => ({
      title: `Save the skill "${name}"?`, confirmLabel: 'Save skill',
      detail: `${oneLine(description)}\n\n${redactSecrets({ input: instructions }).slice(0, 1_500)}`,
    }),
    apply: (input) => {
      const key = keyOf(input.name);
      skills.create({ key, name: input.name, plugin: learnedPluginId, content: skillMarkdown(input) });
      changed();
      return { key, name: input.name, saved: true, where: 'Skills page' };
    },
  }));
}
