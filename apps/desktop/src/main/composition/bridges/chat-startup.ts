import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chatEngineIds, nativeSessionId } from '@difm/contracts';
import type { ChatStartupSlot } from './chat-adapters.ts';

export type ChatStartup = ChatStartupSlot & {
  turn: <T>(agentId: string, call: () => T, receivedAt?: number) => T;
  observe: (input: { runId: string; event: string; data: unknown }) => void;
  forget: (runId: string) => void;
  bridgeDescribe?: (runId: string, handle: () => Promise<Response>) => Promise<Response>;
};
type StartupModule = {
  bindCodexStartup: (input: { now: () => number; write?: (line: string) => void;
    chatEngineIds: typeof chatEngineIds; nativeSessionId: typeof nativeSessionId }) => ChatStartup;
};

const unpackedFallback: ChatStartup = {
  turn: (_agentId, call) => call(), execute: (_runId, call) => call(),
  observe: () => {}, forget: () => {}, bridge: (input) => input, ports: (input) => input,
};

export async function bindEngineStartup({ bundledDir, write }: { bundledDir: string; write?: (line: string) => void }) {
  const entry = join(bundledDir, 'engine-adapters', 'startup.mjs');
  if (!existsSync(entry)) return unpackedFallback;
  const { bindCodexStartup } = await import(pathToFileURL(entry).href) as StartupModule;
  return bindCodexStartup({ now: () => performance.now(), chatEngineIds, nativeSessionId, write });
}
