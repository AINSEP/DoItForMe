import type { ChatFailureReporter, ChatScopeReader, TaskInvocationScope, TaskRunCancel } from '@difm/contracts';
import type { ToolRegistration } from '@jini-ai/core';
import type { TurnPlan } from '@jini-ai/daemon/host';

export type TaskTurnPlanner = (input: { input: { prompt: string }; workDir: string; path: string | undefined }) => TurnPlan;

export type TaskRunPorts = {
  plan: TaskTurnPlanner;
  bindStop: (ports: { lifecycle: () => { cancel: TaskRunCancel } | undefined; report?: ChatFailureReporter }) => (input: { runId: string }) => void;
  scopeTools: (ports: { scopeOf: ChatScopeReader<TaskInvocationScope>; tools: readonly ToolRegistration[] }) => ToolRegistration[];
  visibleTools: (ports: { scope: Pick<TaskInvocationScope, 'task'> | null; toolIds: readonly string[] }) => readonly string[];
};
