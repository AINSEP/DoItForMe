/** Concrete schemas at startup. All other registrations use the Jini catalog. */
export const desktopStartupIds = [
  'run_command', 'undo', 'assistant_render_ui', 'tool_gaps_list',
] as const;

const startup = new Set<string>(desktopStartupIds);
export const desktopStartupToolIds = (available: readonly string[]) => available.filter((id) => startup.has(id));
