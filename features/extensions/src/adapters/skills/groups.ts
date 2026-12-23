import { CommandRefusal } from '@difm/commands';
import type { SkillGroup, SkillGroupInventory, SkillGroupSave } from '@difm/contracts';
import { skillGroupText as text } from '../../core/skills-i18n.ts';
import { installedSkillKey, isLearnedSkill } from '../plugins/learned-skill-files.ts';
import type { SkillLearningStore } from '../plugins/skill-learning-store.ts';
import type { PluginRecord } from '../plugins/registry.ts';

import { bindSkillGroupStorage } from './group-storage.ts';

type Inventory = SkillGroupInventory['skills'];
type AvailableSkill = Inventory[number] & { id?: string; file?: string };
type StoragePorts = Parameters<typeof bindSkillGroupStorage>[0];
type Ports = StoragePorts & {
  records: () => readonly PluginRecord[];
  effectiveFile: (input: { id: string; file: string }) => Promise<string>;
  skills?: SkillLearningStore;
};

function installedIssue(record: PluginRecord) {
  const imported = record.importedSkill;
  if (!record.enabled) return text.disabled;
  if (imported?.capabilities.some((access) => !imported.grants.includes(access))) return text.grants;
}

function listSkills({ records, skills }: Pick<Ports, 'records' | 'skills'>): AvailableSkill[] {
  const installed = records().flatMap((record) => {
    const issue = installedIssue(record);
    return record.skills.map(({ name, file }) => {
      const key = installedSkillKey({ id: record.id, file });
      const reason = skills?.head(key)?.archived ? text.archived : issue;
      return { key, name, file, id: record.id, source: record.name, enabled: !reason, ...(reason && { reason }) };
    });
  });
  const learned = skills?.list().filter((row) => isLearnedSkill(row.key)).map(({ key, name, archived }) => ({
    key, name, source: '', enabled: !archived, ...(archived && { reason: text.archived }),
  })) ?? [];
  return [...installed, ...learned];
}

function checkMembers(members: string[], available: Inventory, existing?: SkillGroup) {
  const valid = new Set([...available.map(({ key }) => key), ...(existing?.members ?? [])]);
  if (members.some((member) => !valid.has(member))) throw new CommandRefusal('INPUT', text.choose);
}

function listGroups(groups: SkillGroup[], skills: Inventory): SkillGroupInventory {
  const byKey = new Map(skills.map((skill) => [skill.key, skill]));
  return { skills, groups: groups.map((group) => ({ ...group, memberAvailability: group.members.map((key) => {
    const skill = byKey.get(key);
    return skill ? { key, name: skill.name, enabled: skill.enabled, reason: skill.reason }
      : { key, name: key, enabled: false, reason: text.missing };
  }) })) };
}

async function readMember(ports: Ports, member: AvailableSkill) {
  try {
    if (member.id && member.file) return await ports.effectiveFile({ id: member.id, file: member.file });
    const head = ports.skills?.head(member.key);
    return head && !head.archived ? ports.skills?.read(head) : undefined;
  } catch (error) {
    ports.report?.({ operation: 'extensions.skill.group.read', error });
    return undefined;
  }
}

function groupText(loaded: string[], skipped: string[]) {
  const note = skipped.length ? `Tell the user these skill group members were unavailable and skipped: ${skipped.join(', ')}.` : '';
  return ['The user selected a skill group for this request. Apply all listed skills subject to the current chat permissions and available tools. File and terminal grants scoped to one imported skill require a separate /skill selection in chat.',
    note, ...loaded].filter(Boolean).join('\n\n');
}

async function groupInstructions(ports: Ports, group: SkillGroup) {
  const available = new Map(listSkills(ports).map((skill) => [skill.key, skill]));
  const loaded: string[] = [];
  const skipped: string[] = [];
  for (const key of group.members) {
    const member = available.get(key);
    const content = member?.enabled ? await readMember(ports, member) : undefined;
    if (content && member) loaded.push(`Skill ${member.name}\n<skill>\n${content}\n</skill>`);
    else skipped.push(member?.name ?? key);
  }
  return groupText(loaded, skipped);
}

export function bindSkillGroups(ports: Ports) {
  const store = bindSkillGroupStorage(ports);
  return {
    ...store,
    list: () => listGroups(store.list(), listSkills(ports).map(({ id: _id, file: _file, ...skill }) => skill)),
    save: (input: SkillGroupSave) => store.save(input, (previous) => checkMembers(input.members, listSkills(ports), previous)),
    instructions: (id: string) => {
      const group = store.find(id);
      return group ? groupInstructions(ports, group) : 'Tell the user the selected skill group is unavailable.';
    },
  };
}

export function selectedSkillGroup(prompt: string) {
  return /^\/skill-group-([a-z0-9][a-z0-9-]{0,63})(?=\s|$)/mu.exec(prompt)?.[1];
}
