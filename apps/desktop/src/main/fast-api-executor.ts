import { classifyAgentServiceFailure } from '@jini-ai/agent-runtime';
import { redactCardNumbers } from '@jini-ai/core/redaction';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fastApiLabel, redactData, redactSecrets, rememberSecret, type VaultDiagnostics, type VaultFastApiUse } from '@difm/contracts';
import { providerTurnAdapters, runProviderToolTurn, type ProviderToolDescriptor } from '@jini-ai/agent-runtime/providers/tool-turn';
import type { createAgentExecutor } from '@jini-ai/daemon';
import type { ProviderToolResult } from '@jini-ai/agent-runtime/providers/tool-turn';
import { z } from 'zod';

type Factory = typeof createAgentExecutor;
type BindExecutor = (ports: {
  keys: VaultFastApiUse;
  lifecycle: Parameters<Factory>[0]['lifecycle'];
  bridge: NonNullable<NonNullable<Parameters<Factory>[1]>['mcpJsonInjection']>;
  catalog: (input: { runId: string }) => readonly ProviderToolDescriptor[];
  executeCommand: (caller: { runId: string; bearer: string; daemonUrl: string },
    request: { name: string; input?: unknown; signal?: AbortSignal }) => Promise<ProviderToolResult> | undefined;
  report?: VaultDiagnostics;
}) => ReturnType<Factory>['run'];
const runtime = { z, fastApiLabel, classifyAgentServiceFailure, providerTurnAdapters, runProviderToolTurn, redactData, redactSecrets, redactCardNumbers, rememberSecret };

export async function loadFastApiExecutor(bundledDir: string) {
  const root = join(bundledDir, 'fast-api');
  const { bindFastApiRuntime } = await import(pathToFileURL(join(root, 'executor.mjs')).href) as {
    bindFastApiRuntime: (input: typeof runtime) => BindExecutor;
  };
  return bindFastApiRuntime(runtime);
}
