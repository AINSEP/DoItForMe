import { z } from 'zod';

const localEngineIds = ['claude', 'codex', 'opencode', 'antigravity'] as const;
export const chatEngineIds: readonly string[] = localEngineIds;
export const setupEngineQuery = z.strictObject({ engineId: z.enum(localEngineIds).optional() });

export function nativeSessionId(value: unknown): string | undefined {
  if (typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(value)) return value;
}

// Previous picker policy for profiles that may still have a saved API preset:
/** Engines the assistant picker may list: the local engines plus the optional Fast API-key preset. */
// API-key presets are now managed separately from the four local engines.
export function isPickerEngine({ id }: { id: string }) {
  return chatEngineIds.includes(id);
}
