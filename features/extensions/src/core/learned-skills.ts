export const learnedPluginId = 'learned-skills';
export const skillSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
export const learnedSkillFile = (name: string) => `skills/${name}/SKILL.md`;
export const installedSkillKey = ({ id, file }: { id: string; file: string }) => `${id}/${file}`;
export const isLearnedSkill = (key: string) => key.startsWith('learned:');
