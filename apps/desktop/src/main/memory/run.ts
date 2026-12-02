import { commandToolIds } from '../commands/mcp.ts';

export const memoryToolIds = ['memory_search', 'memory_propose'] as const;

export const memoryToolGuidance = 'Invoke memory.search when more accepted memory would help. Invoke memory.propose for a lasting fact, preference, or instruction supported by what the user said, especially if the user asks you to remember it. Proposals require the user to accept them in Memory. Keep suggestions brief and omit sensitive values.';

export type DesktopToolProfile = 'full' | 'memory' | 'skills' | 'phone' | 'none';

const phoneTools = new Set(['find', 'get', 'describe_command', 'search_commands', 'invoke']);
export const phoneCommandIds = new Set(['web.fetch', 'integration.listTools', 'integration.call', 'phone.saveAttachment']);

export function desktopToolsForRun({ profile, toolIds }: {
  profile: DesktopToolProfile | undefined; toolIds: readonly string[];
}): readonly string[] {
  if (profile === 'phone') return toolIds.filter((id) => phoneTools.has(id));
  if (profile === 'full') return toolIds;
  if (profile === 'skills') return toolIds.filter((id) => ['find', 'get', 'describe_command', 'search_commands'].includes(id));
  return profile === 'memory' ? toolIds.filter((id) => (id === 'assistant_render_ui' || commandToolIds.some((command) => command === id && command !== 'undo'))) : [];
}
