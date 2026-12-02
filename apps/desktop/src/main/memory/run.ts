export const memoryToolIds = ['memory_search', 'memory_propose'] as const;

export const memoryToolGuidance = 'Use memory_search when more accepted memory would help. Use memory_propose for a lasting fact, preference, or instruction supported by what the user said, especially if the user asks you to remember it. Proposals require the user to accept them in Memory. Keep suggestions brief and omit sensitive values.';

export type DesktopToolProfile = 'full' | 'memory' | 'phone' | 'none';

export const phoneToolIds = ['web_fetch', 'list_external_mcp_tools', 'call_external_mcp_tool', 'phone_save_attachment'] as const;
const phoneTools = new Set<string>(phoneToolIds);

export function desktopToolsForRun({ profile, toolIds }: {
  profile: DesktopToolProfile | undefined; toolIds: readonly string[];
}): readonly string[] {
  if (profile === 'phone') return toolIds.filter((id) => phoneTools.has(id));
  if (profile === 'full') return toolIds;
  return profile === 'memory' ? toolIds.filter((id) => (/^(memory_|library_|pdf_|sheet_)/u.test(id) || ['assistant_render_ui', 'web_fetch', 'read_installed_plugin', 'invoke_plugin_tool'].includes(id))) : [];
}
