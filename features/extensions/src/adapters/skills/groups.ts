import { CommandRefusal } from '@difm/commands';
import type { SkillGroup, SkillGroupInventory, SkillGroupSave } from '@difm/contracts';
import { skillGroupText as text } from '../../core/skills-i18n.ts';
import { installedSkillKey, isLearnedSkill } from '../plugins/learned-skill-files.ts';
import type { SkillLearningStore } from '../plugins/skill-learning-store.ts';
import type { PluginRecord } from '../plugins/registry.ts';

import { installedSkillIssue } from './compatibility.ts';
import { bindSkillGroupStorage } from './group-storage.ts';

type Inventory = SkillGroupInventory['skills'];
type AvailableSkill = Inventory[number] & { id?: string; file?: string };
type StoragePorts = Parameters<typeof bindSkillGroupStorage>[0];
type Ports = StoragePorts & {
  records: () => readonly PluginRecord[];
  effectiveFile: (input: { id: string; file: string; runId?: string }) => Promise<string>;
  skills?: SkillLearningStore;
};

function listSkills({ records, skills }: Pick<Ports, 'records' | 'skills'>, scopedTools = true): AvailableSkill[] {
  const installed = records().flatMap((record) => {
    const issue = installedSkillIssue(record, scopedTools);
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

async function readMember(ports: Ports, member: AvailableSkill, runId: string) {
  try {
    if (member.id && member.file) return await ports.effectiveFile({ id: member.id, file: member.file, runId });
    const head = ports.skills?.head(member.key);
    if (!head || head.archived || !ports.skills) return undefined;
    const content = ports.skills.read(head);
    ports.skills.usage.used({ key: member.key, runId });
    return content;
  } catch (error) {
    const message = error instanceof Error ? 'Skill group file could not be read.' : 'Skill group read failed.';
    ports.report?.({ operation: 'extensions.skill.group.read', error: new Error(message) });
    return undefined;
  }
}

function groupText(loaded: string[], skipped: string[]) {
  const note = skipped.length ? 'Tell the user these skill group members were unavailable and skipped:\n- ' + skipped.join('\n- ') : '';
  return ['The user selected a skill group for this request. Apply all listed skills subject to the current chat permissions and available tools. File and terminal grants scoped to one imported skill require a separate /skill selection in chat.',
    note, ...loaded].filter(Boolean).join('\n\n');
}

function skippedMember(key: string, member?: AvailableSkill) {
  if (!member) return `${key}: ${text.missing}`;
  return `${member.name}: ${member.reason ?? text.unreadable}`;
}

async function groupInstructions(ports: Ports, group: SkillGroup, { scopedTools, runId }: Selection) {
  const available = new Map(listSkills(ports, scopedTools).map((skill) => [skill.key, skill]));
  const loaded: string[] = [];
  const skipped: string[] = [];
  for (const key of group.members) {
    const member = available.get(key);
    const content = member?.enabled ? await readMember(ports, member, runId) : undefined;
    if (content && member) loaded.push(`Skill ${member.name}\n<skill>\n${content}\n</skill>`);
    else skipped.push(skippedMember(key, member));
  }
  return groupText(loaded, skipped);
}

type Selection = { scopedTools: boolean; runId: string };

export function bindSkillGroups(ports: Ports) {
  const store = bindSkillGroupStorage(ports);
  return {
    ...store,
    list: () => listGroups(store.list(), listSkills(ports).map(({ id: _id, file: _file, ...skill }) => skill)),
    save: (input: SkillGroupSave) => store.save(input, (previous) => checkMembers(input.members, listSkills(ports), previous)),
    instructions: (id: string, selection: Selection) => {
      const group = store.find(id);
      return group ? groupInstructions(ports, group, selection) : 'Tell the user the selected skill group is unavailable.';
    },
  };
}

export function selectedSkillGroup(prompt: string) {
  return /^\/skill-group-([a-z0-9][a-z0-9-]{0,63})(?=\s|$)/u.exec(prompt)?.[1];
}
