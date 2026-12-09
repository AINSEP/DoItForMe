import { commandToolIds, type ChatToolProfile } from '@difm/contracts';


export const memoryToolIds = ['memory_search', 'memory_propose'] as const;

export const memoryToolGuidance = 'When the user asks you to recall or apply a saved preference, call memory.search with the relevant words before answering, even in a new chat or when a memory summary is present. Propose preferences without navigating away from chat. Invoke memory.propose for a lasting fact, preference, or instruction supported by what the user said, especially if the user asks you to remember it. Proposals require the user to accept them in Memory. Keep suggestions brief and omit sensitive values.';

export type DesktopToolProfile = ChatToolProfile;

const phoneTools = new Set(['find', 'get', 'describe_command', 'search_commands', 'invoke']);

export function desktopToolsForRun({ profile, toolIds }: {
  profile: DesktopToolProfile | undefined; toolIds: readonly string[];
}): readonly string[] {
  if (profile === 'phone') return toolIds.filter((id) => phoneTools.has(id));
  if (profile === 'full') return toolIds;
  if (profile === 'skills') return toolIds.filter((id) => ['find', 'get', 'describe_command', 'search_commands'].includes(id));
  return profile === 'memory' ? toolIds.filter((id) => (id === 'assistant_render_ui' || commandToolIds.some((command) => command === id && command !== 'undo'))) : [];
}
