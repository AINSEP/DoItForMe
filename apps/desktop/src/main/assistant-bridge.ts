import type { RunLifecycle } from '@jini-ai/daemon';
import type { AssistantBridgeAppPort } from '@jini-ai/daemon/host';
import { bindAssistantBridge as bindBridge } from './composition/bridges/chat-adapters.ts';
import { priorFailure } from './composition/diagnostics/dispatcher.ts';
import { commandBodyLimit, noteApprovalInterruption } from './composition/bridges/admin-activity.ts';
import type { CommandActivitySink } from './chat-activity-port.ts';

export function bindAssistantBridge({ dispatch }: Pick<CommandActivitySink, 'dispatch'>,
  { readContext, readRun, ...ports }: Pick<Parameters<typeof bindBridge>[0], 'run' | 'describe'> & {
    readContext: (input: { runId: string }) => { route: string; recordId: string | undefined; changedAt?: number } | undefined;
    readRun: (input: { runId: string }) => ReturnType<RunLifecycle['get']> | undefined;
  }): AssistantBridgeAppPort {
  return {
    ...bindBridge({ ...ports, observe: dispatch, priorFailure, commandBodyLimit, noteApprovalInterruption }),
    // Jini 0.7.8 advertises active context only when the host binds a run-scoped reader.
    readActiveContext: async ({ runId }) => {
      const run = await readRun({ runId });
      const context = readContext({ runId });
      if (!context || run?.startedAt === undefined) return { active: false };
      const path = '/' + context.route.replace(/^\/+/, '');
      const ts = context.changedAt ?? run.startedAt;
      return { active: true, resourceRef: context.recordId ?? path, resourceName: null,
        detail: path, ts, ageMs: Math.max(0, Date.now() - ts), pageContext: { path } };
    },
  };
}
