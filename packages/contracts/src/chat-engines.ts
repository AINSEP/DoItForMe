import { z } from 'zod';
import { fastApiId } from './fast-api.ts';

/** The only local engines DIFM offers: Claude Code, Codex and agy (Antigravity). Never OpenCode. */
const localEngineIds = ['claude', 'codex', 'antigravity'] as const;
export const chatEngineIds: readonly string[] = localEngineIds;
export const setupEngineQuery = z.strictObject({ engineId: z.enum(localEngineIds).optional() });

export function nativeSessionId(value: unknown): string | undefined {
  if (typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(value)) return value;
}

/** Engines the assistant picker may list: the local engines plus the optional Fast API-key preset. */
export function isPickerEngine({ id }: { id: string }) {
  return chatEngineIds.includes(id) || id === fastApiId;
}
