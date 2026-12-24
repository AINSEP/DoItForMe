import { revisionBinding } from '@difm/commands';
import { z } from 'zod';
import { redactSecrets } from '@difm/contracts';
import { jsonOutput, command } from '../commands.ts';
import type { DesktopRegistry } from '../commands.ts';
import { learnedPluginId, skillSlug } from '../../core/learned-skills.ts';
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
    id: 'skill.create', approvalCopy: { title: 'Create this skill?', summary: 'Saves a new skill the assistant can follow later.', actionVerb: 'Create skill' }, input: skillCreate, risk: 'external',
    riskFor: (_, caller) => caller.actor === 'agent' ? 'external' : 'local-reversible',
    description: 'Create and save a new reusable learned skill from chat instructions after owner approval.\nUse when: the user asks to create a skill from the current conversation or save a repeatable workflow (such as a weekly-review skill); use this instead of writing SKILL.md files manually.\nDon\'t use when: managing or reviewing existing skills in the Skills UI (skill.* UI commands) or saving a single task answer/fact (use task.saveReference).\nArguments: `name` (lowercase hyphenated slug, 1–80 chars, e.g. "weekly-review"), `description` (one-sentence summary, 1–300 chars), and `instructions` (Markdown steps without YAML frontmatter, 1–14,000 chars; omit secrets, personal names, account details, and file paths).\nReturns: `{ key, name, saved: true, where: "Skills page" }` where `key` is `learned:<name>`.\nSide effects: writes a redacted SKILL.md entry under the learned skills plugin and publishes a Skills change event (external risk for agent callers, requiring owner approval; local-reversible for user callers).\nFails when: CommandRefusal(\'INPUT\') if name fails skillSlug validation or description/instructions are empty/oversized; CommandApprovalError if approval is declined or cancelled; CommandRefusal(\'CHANGED\') if the skill head version changed before apply; CommandRefusal(\'BUSY\') during undo.\nKeywords: create skill, save reusable workflow, make skill from chat. Example requests: "create a skill from this chat"; "make a weekly-review skill I can reuse later".',
    approvalBinding: revisionBinding('1', 'skill.create', skillCreate, ({ name }) => skills.head(keyOf(name))?.versionId ?? 'new'),
    approval: ({ name, description, instructions }) => ({
      title: `Save the skill "${name}"?`, confirmLabel: 'Save skill',
      detail: `${oneLine(description)}\n\n${redactSecrets({ input: instructions })}`,
    }),
    apply: (input) => {
      const key = keyOf(input.name);
      skills.create({ key, name: input.name, plugin: learnedPluginId, content: skillMarkdown(input) });
      changed();
      return { key, name: input.name, saved: true, where: 'Skills page' };
    },
  }));
}
