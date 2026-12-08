import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { claudeChromeRunOptions, commandToolIds, type ChatFailureReporter, type ChatScopeReader } from '@difm/contracts';
import { taskSystemPrompt } from '../adapters/task-runner-context.ts';
import type { TaskRunner } from '../adapters/task-runner-storage.ts';
import type { Claim } from '../core/types.ts';

const taskTools = commandToolIds.filter((id) => id !== 'undo');

export function visibleDesktopTools({ scope, toolIds }: { scope: Pick<InvocationScope, 'task'> | null; toolIds: readonly string[] }) {
  if (!scope) return [];
  return scope.task ? taskTools : toolIds;
}

type InvocationScope = { task?: Claim; ocrVision?: true; phone?: { check(): void } };
type ScopeOf = ChatScopeReader<InvocationScope>;
type Stop = (input: { runId: string; reason: string }) => Promise<unknown> | undefined;

export function scopeDesktopTools({ tools, scopeOf, phoneToolAllowed }: {
  tools: readonly ToolRegistration[]; scopeOf: ScopeOf; phoneToolAllowed: (id: string) => boolean;
}) {
  return tools.map((tool): ToolRegistration => ({
    ...tool,
    handler: async (context, options) => {
      const scope = scopeOf({ runId: context.run.id });
      if (!scope || scope.task || scope.ocrVision) {
        throw new ToolInputError({ message: 'This tool is unavailable in the current run.' });
      }
      if (scope.phone) {
        if (!phoneToolAllowed(tool.descriptor.id)) {
          throw new ToolInputError({ message: 'This tool is unavailable in phone runs.' });
        }
        scope.phone.check();
      }
      return tool.handler(context, options);
    },
  }));
}

export function bindTaskExternalReads({ scopeOf, runner }: { scopeOf: ScopeOf; runner: Pick<TaskRunner, 'active' | 'reserveReceipt' | 'finishReceipt'> }) {
  return ({ runId }: { runId: string }) => {
    const claim = scopeOf({ runId })?.task;
    if (!claim) return undefined;
    runner.active(claim);
    return {
      reserve: ({ operation, target }: { operation: string; target: string }) => {
        if (scopeOf({ runId })?.task?.attemptId !== claim.attemptId) {
          throw new ToolInputError({ message: 'The task run is no longer active.' });
        }
        return runner.reserveReceipt({ ...claim, operation, target });
      },
      finish: runner.finishReceipt,
    };
  };
}

export function bindTaskRunStop({ cancel, report }: { cancel: Stop; report?: ChatFailureReporter }) {
  return ({ runId }: { runId: string }) => {
    // Give the call that recorded the terminal step a chance to return its result.
    const timer = setTimeout(() => {
      void cancel({ runId, reason: 'The task reached a stopping point.' })?.catch((error: unknown) =>
        report?.({ operation: 'taskRun.stop', error }));
    }, 250);
    timer.unref();
  };
}

export function taskTurnPlan({ input, workDir, path }: {
  input: { prompt: string }; workDir: string; path: string | undefined;
}) {
  // Dedicated task runs have no interactive browser scope. The desktop chat
  // policy resolves a browser only for turns with that scope.
  const { chromeIntegration, browserDenies } = claudeChromeRunOptions('none');
  return {
    prompt: input.prompt, cwd: workDir, auditLocation: 'desktop-task', allowPersonalMcpSetup: false,
    runOptions: {
      permissionMode: 'restricted' as const, nativeToolAccess: false, chromeIntegration,
      nativeCapabilities: { shell: false, fileWrite: false, subagents: false, web: false, userMcp: false, userSettings: false, workflows: false },
      ...(path === undefined ? {} : { credentialEnv: { PATH: path } }),
      allowedTools: [...taskTools, 'execute_delegated_tool', 'read_tool_result'].map((id) => `mcp__jini__${id}`),
      disallowedTools: ['Read', 'Glob', 'Grep', ...browserDenies, 'Computer'],
      systemPromptOverlay: taskSystemPrompt,
    },
  };
}
