import { createToolRegistry, ToolInputError } from '@jini-ai/core';
import { createToolExecutor } from '@jini-ai/daemon';
import { contributeObservabilityTools } from '@jini-ai/observability/tool-registrations';
import type { ObservabilityServer } from '@jini-ai/observability/server';
import { jsonOutput } from '@difm/commands';
import { z } from 'zod';
import { command, type CommandCaller, type DesktopRegistry } from '../../commands/service.ts';
import { RequestRefusal } from './catalog.ts';

const principal = { id: 'desktop-operator', roles: ['owner'] };
export const observabilityCommandExamples: Record<string, Record<string, unknown>> = {
  observability_clear_trace: {},
  observability_compare_versions: { releaseKind: 'version', baseline: '1.0.0', candidate: '1.1.0' },
  observability_read_ai_runs: {},
  observability_read_ai_totals: {},
  observability_read_crashes: {},
  observability_read_error: { errorId: 'ERR-0000-0000-0000-0000' },
  observability_read_error_groups: {},
  observability_read_error_occurrences: { groupId: '0123456789abcdef0123456789abcdef' },
  observability_read_examples: { kind: 'operation', name: 'agent.run' },
  observability_read_export_status: {},
  observability_read_freezes: {},
  observability_read_job_totals: {},
  observability_read_jobs: {},
  observability_read_launches: {},
  observability_read_losses: {},
  observability_read_page_paint_totals: {},
  observability_read_page_paints: {},
  observability_read_process_memory: {},
  observability_read_product_usage: {},
  observability_read_resource_samples: {},
  observability_read_resource_series: { bucketMs: 60_000 },
  observability_read_slowest: {},
  observability_read_startup_steps: {},
  observability_read_timings: {},
  observability_read_trace_spans: { traceId: '0123456789abcdef0123456789abcdef' },
  observability_read_warnings: {},
  observability_run_self_test: {},
};
const input = z.record(z.string(), z.unknown());
const schema = z.record(z.string(), z.unknown());

function commandFor(descriptor: ReturnType<ReturnType<typeof createToolRegistry>['list']>[number],
  execute: (id: string, input: unknown, caller: CommandCaller) => Promise<unknown>) {
  const { id, description, requiresConfirmation, sideEffects } = descriptor;
  return command({
    id, description: description ?? id, input, inputSchema: schema.parse(descriptor.inputSchema), output: jsonOutput,
    example: observabilityCommandExamples[id] ?? {}, usageNotes: 'Uses the local workspace trace. Use IDs from the corresponding observability reads.',
    risk: requiresConfirmation ? 'destructive' : sideEffects === 'none' ? 'read' : 'local-reversible',
    ...(requiresConfirmation ? {
      approvalCopy: { title: 'Clear recorded data', summary: 'Permanently delete the selected local trace history.', actionVerb: 'Clear' },
      approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless' as const,
        reason: 'The explicit time cutoff or all-records scope is bound to the approved request.' } },
    } : {}),
    apply: (args, caller) => execute(id, args, caller),
  });
}

// The host exposes the same local reader as the Product usage route.
function bindProductUsage(registry: DesktopRegistry, server: ObservabilityServer, checkAccess: (caller: CommandCaller) => void) {
  const read = server.reader.readProductUsage?.bind(server.reader);
  if (!read) return;
  registry.register(command({
    id: 'observability_read_product_usage', risk: 'read', output: jsonOutput, example: {},
    description: 'Read local product event counts and first and last occurrence times. Filter by app version and time range in epoch milliseconds.\nKeywords: product usage, local event counts, feature usage, local analytics, usage by version. Examples: "Show local product usage counts", "Compare product event counts by app version", "When was each product event last recorded?"',
    usageNotes: 'Use an empty input for all recorded versions or specify appVersion. Supply since and until in epoch milliseconds.',
    input: z.strictObject({
      since: z.int().nonnegative().optional(), until: z.int().nonnegative().optional(),
      appVersion: z.string().max(256).optional(), limit: z.int().positive().optional(),
    }),
    apply: async (query, caller) => {
      checkAccess(caller);
      return read(query);
    },
  }));
}

export function bindObservabilityTools(registry: DesktopRegistry, server: ObservabilityServer, detailsEnabled: () => boolean) {
  const checkAccess = (caller: CommandCaller) => {
    if (caller.actor === 'agent' && !detailsEnabled()) throw new RequestRefusal('ERROR_DETAILS_OFF');
  };
  bindProductUsage(registry, server, checkAccess);
  const tools = createToolRegistry({});
  const registrations = contributeObservabilityTools({}).build({
    workspaceId: 'desktop', authorize: async ({ principalId }) => ({ allowed: principalId === principal.id, reason: 'Local workspace access' }),
    traceTimings: server.reader, readExportStatus: () => server.exportStatus(), readLosses: () => server.readLosses(),
    ...(server.clear ? { clearTrace: server.clear } : {}), ...(server.selfTest ? { runSelfTest: server.selfTest } : {}),
  }, {});
  const executor = createToolExecutor({ registry: tools });
  const execute = async (toolId: string, args: unknown, caller: CommandCaller) => {
    checkAccess(caller);
    const result = await executor.execute({ principal, run: { id: caller.turn }, toolId, input: args },
      caller.signal ? { signal: caller.signal } : {});
    if (result.status !== 'completed') throw new ToolInputError({ message: result.error ?? 'Observability command did not complete.' });
    return result.output;
  };
  for (const registration of registrations) {
    const { descriptor } = registration;
    // The typed desktop command owns the approval card and its input binding.
    tools.register({ ...registration, descriptor: { ...descriptor, requiresConfirmation: false } });
    registry.register(commandFor(descriptor, execute));
  }
}
