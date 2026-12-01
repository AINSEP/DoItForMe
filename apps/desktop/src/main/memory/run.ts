import { commandToolIds } from '../commands/mcp.ts';
export const memoryToolIds = ['memory_search', 'memory_propose'] as const;

export function usesMemoryOnlyMcp({ id }: { id: string }) {
  return id === 'opencode';
}

export const memoryToolGuidance = 'Invoke memory.search when more accepted memory would help. Invoke memory.propose for a lasting fact, preference, or instruction supported by what the user said, especially if the user asks you to remember it. Proposals require the user to accept them in Memory. Keep suggestions brief and omit sensitive values.';

export type DesktopToolProfile = 'full' | 'memory' | 'none';

export function desktopToolsForRun({ profile, toolIds }: {
  profile: DesktopToolProfile | undefined; toolIds: readonly string[];
}): readonly string[] {
  if (profile === 'full') return toolIds;
  return profile === 'memory' ? toolIds.filter((id) => (id === 'assistant_render_ui' || commandToolIds.some((command) => command === id && command !== 'undo'))) : [];
}
