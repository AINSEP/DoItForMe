import { askChoiceToolId } from '@difm/contracts';

/** Concrete schemas at startup. All other registrations use the Jini catalog. */
export const desktopStartupIds = [
  'assistant_render_ui', askChoiceToolId, 'tool_gaps_list',
] as const;

const startup = new Set<string>(desktopStartupIds);
export const desktopStartupToolIds = (available: readonly string[]) => available.filter((id) => startup.has(id));
