import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import type { TurnInput, TurnPlan } from '@jini-ai/daemon/host';
import { desktopToolsForRun } from './memory/run.ts';
import { taskSystemPrompt } from './task-runner-context.ts';
import { taskToolIds } from './task-runner-tools.ts';
import type { DesktopRunScope } from './desktop-agent-turn-policy.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import type { TaskRunner } from './task-runner-storage.ts';

const taskExternalIds = ['list_external_mcp_tools', 'call_external_mcp_tool'];
const taskTools = [...taskToolIds, ...taskExternalIds];
const taskExclusiveTools = new Set<string>(taskToolIds);

export function visibleDesktopTools({ scope, toolIds }: { scope: DesktopRunScope | null; toolIds: readonly string[] }) {
  if (!scope) return [];
  return scope.task ? taskTools : toolIds.filter((id) => !taskExclusiveTools.has(id));
}
type ScopeOf = (input: { runId: string }) => DesktopRunScope | null;
type Lifecycle = DesktopChat['host']['lifecycle'];

export function scopeDesktopTools({ tools, scopeOf }: { tools: readonly ToolRegistration[]; scopeOf: ScopeOf }) {
  return tools.map((tool): ToolRegistration => ({
    ...tool,
    handler: async (context, options) => {
      const scope = scopeOf({ runId: context.run.id });
      if (!scope || (scope.task && !taskExternalIds.includes(tool.descriptor.id))) {
        throw new ToolInputError({ message: 'This tool is unavailable in the current run.' });
      }
      if (scope.phone) {
        if (!desktopToolsForRun({ profile: 'phone', toolIds: [tool.descriptor.id] }).length) {
          throw new ToolInputError({ message: 'This tool is unavailable in phone runs.' });
        }
        scope.phone.check();
      }
      return tool.handler(context, options);
    },
  }));
}

export function bindTaskExternalReads({ scopeOf, runner }: { scopeOf: ScopeOf; runner: TaskRunner }) {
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

export function bindTaskRunStop({ lifecycle }: { lifecycle: () => Lifecycle | undefined }) {
  return ({ runId }: { runId: string }) => {
    // Give the call that recorded the terminal step a chance to return its result.
    const timer = setTimeout(() => {
      void lifecycle()?.cancel({ runId, reason: 'The task reached a stopping point.' }).catch(() => {});
    }, 250);
    timer.unref();
  };
}

export function taskTurnPlan({ input, workDir, path }: {
  input: TurnInput; workDir: string; path: string | undefined;
}): TurnPlan {
  return {
    prompt: input.prompt, cwd: workDir, auditLocation: 'desktop-task', allowPersonalMcpSetup: false,
    runOptions: {
      permissionMode: 'restricted', nativeToolAccess: false, chromeIntegration: false,
      nativeCapabilities: { shell: false, fileWrite: false, subagents: false, web: false, userMcp: false, userSettings: false, workflows: false },
      ...(path === undefined ? {} : { credentialEnv: { PATH: path } }),
      allowedTools: [...taskTools, 'execute_delegated_tool', 'read_tool_result'].map((id) => `mcp__jini__${id}`),
      disallowedTools: ['Read', 'Glob', 'Grep', 'mcp__claude-in-chrome__*', 'Computer'],
      systemPromptOverlay: taskSystemPrompt,
    },
  };
}
