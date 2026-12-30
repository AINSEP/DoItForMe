import { z } from 'zod';

// Previous policy before provider-aware model selection:
/** The only local engines DIFM offers: Claude Code, Codex and agy (Antigravity). Never OpenCode. */
// OpenCode now requires an explicit provider model at launch. Keep agy's launcher ID stable.
export const externalDriverEngineId = 'external-driver';

const localEngineIds = ['claude', 'codex', 'opencode', 'antigravity'] as const;
export const chatEngineIds: readonly string[] = localEngineIds;
/** RUN_ERROR code for a reply the engine itself could not give: usage limit, sign-in, outage or a missing engine. */
export const engineFailureCode = 'difm.engine.failed';
/** The same, after a tool or app command already ran in that turn, so the request must not be sent again as it was. */
export const engineFailureAfterStepsCode = 'difm.engine.failed-after-steps';
export const setupEngineQuery = z.strictObject({ engineId: z.enum(localEngineIds).optional() });

export function nativeSessionId(value: unknown): string | undefined {
  if (typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(value)) return value;
}

// Previous picker policy for profiles that may still have a saved API preset:
/** Engines the assistant picker may list: the local engines plus the optional Fast API-key preset. */
// API-key presets are now managed separately from the four local engines.
export function isPickerEngine({ id }: { id: string }) {
  return id === externalDriverEngineId || chatEngineIds.includes(id);
}
