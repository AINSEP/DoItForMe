import { installedSkillToolId, learnedSkillToolId } from '../plugins/learned-skill-tool.ts';

export const memoryToolIds = ['memory_search', 'memory_propose'] as const;

export const memoryToolGuidance = 'Use memory_search when more accepted memory would help. Use memory_propose for a lasting fact, preference, or instruction supported by what the user said, especially if the user asks you to remember it. Proposals require the user to accept them in Memory. Keep suggestions brief and omit sensitive values.';

export type DesktopToolProfile = 'full' | 'memory' | 'skills' | 'none';

export function desktopToolsForRun({ profile, toolIds }: {
  profile: DesktopToolProfile | undefined; toolIds: readonly string[];
}): readonly string[] {
  if (profile === 'full') return toolIds;
  if (profile === 'skills') return toolIds.filter((id) => id === installedSkillToolId || id === learnedSkillToolId);
  return profile === 'memory' ? toolIds.filter((id) => (/^(memory_|library_|pdf_|sheet_)/u.test(id) || ['assistant_render_ui', 'web_fetch', installedSkillToolId, learnedSkillToolId, 'invoke_plugin_tool'].includes(id))) : [];
}
