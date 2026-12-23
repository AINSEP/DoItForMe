import { useT } from '@jini-ai/ui';
import { skillGroupText, useSkillGroups, type SkillGroupActions } from '@difm/extensions/react';
import { invoke, readBridge } from '../bridge.ts';

export const skillGroupActions: SkillGroupActions = {
  list: () => invoke('skill.group.list', {}),
  save: (input) => invoke('skill.group.save', input),
  remove: (input) => invoke('skill.group.delete', input),
  subscribe: (listener) => {
    const bridge = readBridge({ win: window });
    const plugins = bridge?.plugins?.onChanged?.({ listener });
    const skills = bridge?.skills?.onChanged({ listener });
    return () => { plugins?.(); skills?.(); };
  },
};

export function useSkillGroupDiscovery() {
  const t = useT();
  const { inventory } = useSkillGroups(skillGroupActions);
  if (!inventory?.groups.length) return undefined;
  return {
    id: 'skill-groups',
    label: t(skillGroupText.groups),
    items: inventory.groups.map(({ id, name }) => ({
      id: `group:${id}`, kind: 'skill-group', label: name, keywords: [`skill-group-${id}`],
      insertText: `\n/skill-group-${id}\n`,
    })),
  };
}
