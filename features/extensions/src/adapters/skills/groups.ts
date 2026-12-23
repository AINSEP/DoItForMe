import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { skillGroup, type SkillGroup, type SkillGroupInventory, type SkillGroupSave } from '@difm/contracts';
import { installedSkillKey, isLearnedSkill } from '../plugins/learned-skill-files.ts';
import type { SkillLearningStore } from '../plugins/skill-learning-store.ts';
import type { ExtensionReporter } from '../failures.ts';
import type { PluginRecord } from '../plugins/registry.ts';

const key = 'skill-groups';
const maxGroups = 30;
const storedGroups = z.array(skillGroup).max(maxGroups);
type Values = { read: (input: { key: string }) => unknown; set: (input: { key: string; value: unknown }) => void };
type Inventory = SkillGroupInventory['skills'];
type AvailableSkill = Inventory[number] & { id?: string; file?: string };

type Ports = {
  values: Values; records: () => readonly PluginRecord[];
  effectiveFile: (input: { id: string; file: string }) => Promise<string>;
  skills?: SkillLearningStore; report?: ExtensionReporter; changed: () => void;
};

function accessible(record: PluginRecord) {
  const imported = record.importedSkill;
  return record.enabled && (!imported || imported.capabilities.every((access) => imported.grants.includes(access)));
}

function listSkills({ records, skills }: Pick<Ports, 'records' | 'skills'>): AvailableSkill[] {
  const installed = records().flatMap((record) => record.skills.map(({ name, file }) => ({
    key: installedSkillKey({ id: record.id, file }), name, file, id: record.id, source: record.name, enabled: accessible(record),
  })));
  const learned = skills?.list().filter((row) => isLearnedSkill(row.key)).map(({ key, name, archived }) => ({
    key, name, source: '', enabled: !archived,
  })) ?? [];
  return [...installed, ...learned];
}

function chooseId(name: string, groups: SkillGroup[]) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 52) || 'group';
  return groups.some(({ id }) => id === slug) ? `${slug}-${randomUUID().slice(0, 8)}` : slug;
}

function checkMembers(members: string[], available: Inventory, existing?: SkillGroup) {
  const valid = new Set([...available.map(({ key }) => key), ...(existing?.members ?? [])]);
  if (members.some((member) => !valid.has(member))) throw new Error('Choose skills from the list.');
}

function updateGroups({ groups, input, available }: { groups: SkillGroup[]; input: SkillGroupSave; available: Inventory }) {
  const existing = groups.find(({ id }) => id === input.id);
  if (input.id && !existing) throw new Error('This skill group is unavailable.');
  if (!existing && groups.length >= maxGroups) throw new Error('You can save up to 30 skill groups.');
  const others = groups.filter(({ id }) => id !== input.id);
  if (others.some(({ name }) => name.toLowerCase() === input.name.toLowerCase())) throw new Error('A skill group already uses this name.');
  checkMembers(input.members, available, existing);
  const group = { id: existing?.id ?? chooseId(input.name, groups), name: input.name, members: input.members };
  return { group, next: [...others, group].sort((a, b) => a.name.localeCompare(b.name)) };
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
  const read = () => storedGroups.parse(ports.values.read({ key }) ?? []);
  const write = (groups: SkillGroup[]) => { ports.values.set({ key, value: groups }); ports.changed(); };
  return {
    list: (): SkillGroupInventory => ({ groups: read(), skills: listSkills(ports).map(({ key, name, source, enabled }) => ({ key, name, source, enabled })) }),
    save: (input: SkillGroupSave) => {
      const { group, next } = updateGroups({ groups: read(), input, available: listSkills(ports) });
      write(next);
      return group;
    },
    find: (id: string) => read().find((group) => group.id === id),
    remove: (id: string) => {
      const groups = read();
      const next = groups.filter((group) => group.id !== id);
      if (next.length === groups.length) throw new Error('This skill group is unavailable.');
      write(next);
    },
    instructions: (id: string) => {
      const group = read().find((entry) => entry.id === id);
      return group ? groupInstructions(ports, group) : 'Tell the user the selected skill group is unavailable.';
    },
  };
}

export function selectedSkillGroup(prompt: string) {
  return /^\/skill-group-([a-z0-9][a-z0-9-]{0,63})(?=\s|$)/mu.exec(prompt)?.[1];
}
