/**
 * @file The renderer <-> main contract: the only things the preload exposes.
 *
 * Pure constants and types, with no Electron or Node import, so main, the preload, and the
 * renderer all name one shape. Grow this deliberately: every addition is new reachable surface.
 */
import type { AgentInventorySummary } from '@jini-ai/core/contracts/agents/inventory';

/** IPC channel answering with the app's version string. */
export const APP_VERSION_CHANNEL = 'difm:app:get-version';

/** Global the preload installs on `window` (via `contextBridge.exposeInMainWorld`). */
export const BRIDGE_GLOBAL = 'difm';

export const CODEX_AGENT_ID = 'codex';
export const CHAT_CHANNELS = {
  start: 'difm:chat:start',
  stop: 'difm:chat:stop',
  event: 'difm:chat:event',
  inventory: 'difm:chat:inventory',
} as const;

export type ChatStart = { readonly requestId: string; readonly prompt: string };
export type ChatEvent = { readonly requestId: string } & (
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'end'; readonly status: 'succeeded' | 'failed' | 'canceled' }
);

export interface ChatBridge {
  start: (input: ChatStart) => Promise<{ runId: string }>;
  stop: (input: { runId: string }) => Promise<void>;
  onEvent: (input: { listener: (event: ChatEvent) => void }) => () => void;
  listAgents: (input: { rescan: boolean }) => Promise<AgentInventorySummary[]>;
}

/** What the renderer may ask main for. */
export interface DifmBridge {
  readonly getAppVersion: () => Promise<string>;
  readonly chat: ChatBridge;
}
