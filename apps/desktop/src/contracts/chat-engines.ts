import { fastApiId } from './fast-api.ts';

/** The only local engines DIFM offers: Claude Code, Codex and agy (Antigravity). Never OpenCode. */
export const chatEngineIds: readonly string[] = ['claude', 'codex', 'antigravity'];

/** Engines the assistant picker may list: the local engines plus the optional Fast API-key preset. */
export function isPickerEngine({ id }: { id: string }) {
  return chatEngineIds.includes(id) || id === fastApiId;
}
