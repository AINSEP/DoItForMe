import { revisionBinding } from '@difm/commands';
import { skillGroup, skillGroupDelete, skillGroupInventory, skillGroupList, skillGroupSave, type SkillGroupInventory } from '@difm/contracts';
import { z } from 'zod';
import { command, type DesktopRegistry } from '../commands.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';

function skillPage({ groups, skills }: SkillGroupInventory, { query = '', offset = 0, limit = 12 }: z.infer<typeof skillGroupList>) {
  const needle = query.toLowerCase();
  const matches = skills.filter(({ name, source }) => `${name} ${source}`.toLowerCase().includes(needle));
  const next = offset + limit;
  return { groups, skills: matches.slice(offset, next), nextOffset: next < matches.length ? next : undefined };
}

export function registerSkillGroupCommands({ registry, packages }: { registry: DesktopRegistry; packages: PluginPackages }) {
  const groups = packages.skillGroups;
  registry.register(command({
    id: 'skill.group.list', risk: 'read', input: skillGroupList, output: skillGroupInventory,
    description: 'List saved skill groups, their member keys, and installed or learned skills available for membership. Each group can be selected in the composer with /skill-group- followed by its id. Use query to filter the member picker by name or source. Follow nextOffset with the same query to see more members.\nKeywords: list skill groups, grouped skills. Examples: "List my skill groups"; "Which skills can I add to my group?".',
    apply: async (input, caller) => {
      await packages.ready;
      const result = groups.list();
      return caller.actor === 'user' && !Object.keys(input).length ? result : skillPage(result, input);
    },
  }));
  registry.register(command({
    id: 'skill.group.save', risk: 'local-reversible', input: skillGroupSave, output: skillGroup,
    description: 'Create or update a named skill group. Omit id to create it. Use skill.group.list for the id when editing, and send the desired name and full list of member keys.\nKeywords: create skill group, rename skill group, edit group members. Examples: "Group my weekly-planning skills"; "Rename that group and add the review skill to it".',
    apply: async (input) => { await packages.ready; return groups.save(input); },
  }));
  registry.register(command({
    id: 'skill.group.delete', risk: 'destructive', input: skillGroupDelete, output: skillGroupDelete,
    riskFor: (_, caller) => caller.actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'skill.group.delete', skillGroupDelete, ({ id }) => JSON.stringify(groups.find(id) ?? null)),
    description: 'Delete a named skill group using its id from skill.group.list. Requires approval and keeps the member skills installed.\nKeywords: delete skill group, remove group. Examples: "Delete my weekly planning group"; "Remove the unused skill group".',
    apply: ({ id }) => { groups.remove(id); return { id }; },
  }));
}
