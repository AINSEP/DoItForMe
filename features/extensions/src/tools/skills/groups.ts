import { agentDestructive, revisionBinding, trashingInverse, trashReview } from '@difm/commands';
import { skillGroup, skillGroupDelete, skillGroupInventory, skillGroupList, skillGroupRestore, skillGroupSave, type SkillGroupInventory } from '@difm/contracts';
import { z } from 'zod';
import { skillGroupText as text } from '../../core/skills-i18n.ts';
import { command, type DesktopRegistry } from '../commands.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';

function skillPage({ groups, skills }: SkillGroupInventory, { query = '', offset = 0, limit = 12 }: z.infer<typeof skillGroupList>) {
  const needle = query.toLowerCase();
  const matches = skills.filter(({ name, source }) => `${name} ${source}`.toLowerCase().includes(needle));
  const next = offset + limit;
  return { groups, skills: matches.slice(offset, next), nextOffset: next < matches.length ? next : undefined };
}

export function registerSkillGroupCommands({ registry, packages }: { registry: DesktopRegistry; packages: Pick<PluginPackages, 'ready' | 'skillGroups'> }) {
  const groups = packages.skillGroups;
  registry.register(command({
    id: 'skill.group.list', risk: 'read', input: skillGroupList, output: skillGroupInventory,
    description: 'List saved skill groups including the revision, availability and reason for each member, plus available installed or learned skills. Each group can be selected in the composer with /skill-group- followed by its id. Use query to filter the member picker by name or source. Follow nextOffset with the same query to see more members.\nKeywords: list skill groups, grouped skills. Examples: "List my skill groups"; "Which skills can I add to my group?".',
    apply: async (input, caller) => {
      await packages.ready;
      const result = groups.list();
      return caller.actor === 'user' && !Object.keys(input).length ? result : skillPage(result, input);
    },
  }));
  registry.register(command({
    id: 'skill.group.save', risk: 'local-reversible', input: skillGroupSave, output: skillGroup,
    description: 'Create or update a named skill group. Omit id to create it. Use skill.group.list for the id and expectedRevision when editing, and send the desired name and full list of member keys.\nKeywords: create skill group, rename skill group, edit group members. Examples: "Group my weekly-planning skills"; "Rename that group and add the review skill to it".',
    apply: async (input) => { await packages.ready; return groups.save(input); },
    inverse: ({ id }, actor) => {
      const previous = id ? groups.find(id) : undefined;
      return (saved) => {
        const undo = groups.undoSave(saved, previous, actor);
        return id ? undo : trashingInverse('Skill group: ' + saved.name, undo);
      };
    },
  }));
  registry.register(command({
    id: 'skill.group.delete', approvalCopy: { title: 'Delete this skill group?', summary: 'Removes this group of skills.', actionVerb: 'Delete group' }, risk: 'destructive', input: skillGroupDelete, output: skillGroup.pick({ id: true }),
    riskFor: agentDestructive,
    approvalBinding: revisionBinding('2', 'skill.group.delete', skillGroupDelete, async (input) => {
      await packages.ready;
      return String(groups.requireRevision(input).revision);
    }),
    approval: async (input) => {
      await packages.ready;
      const card = trashReview('skill group', groups.requireRevision(input).name);
      return { ...card, detail: card.detail + '\n' + text.keepsSkills };
    },
    description: 'Move a skill group to Trash using its id and expectedRevision from skill.group.list. The assistant needs approval. Its skills stay installed.\nKeywords: delete skill group, remove group. Examples: "Delete my weekly planning group"; "Move the unused skill group to Trash".',
    apply: async (input, caller) => { await packages.ready; return groups.remove(input, caller); },
  }));
  registry.register(command({
    id: 'skill.group.restore', risk: 'local-reversible', input: skillGroupRestore, output: skillGroup,
    description: 'Restore a skill group from Trash. Use the Trash item id from trash.list with kind "Skill group". The group returns with the same id.\nKeywords: restore skill group, recover deleted group. Examples: "Restore my weekly planning group"; "Recover the group I moved to Trash".',
    apply: async ({ id }, { actor }) => { await packages.ready; return groups.restore(id, actor); },
  }));
}
