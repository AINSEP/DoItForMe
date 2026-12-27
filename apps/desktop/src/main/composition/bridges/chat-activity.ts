import { isStepPayload } from '@difm/chat';
import type { ErrorReporter } from '@jini-ai/core/errors/reporter';
import type { BindChatActivity } from '../../chat-activity-port.ts';
import { resolveCommandId } from '../../commands/mcp.ts';
import type { DesktopRegistry } from '../../commands/service.ts';
import { viewOnlyCommands } from '../../commands/view-only-commands.ts';
import { bindCommandActivity, bindRunActivity, gapListDescriptor, type ObserveEvalEvent } from './admin-activity.ts';
import type { ToolActivity } from './admin-storage.ts';

export function bindChatActivity({ activity, registry, reporter, observeEvalEvent }: {
  activity: ToolActivity; registry: Pick<DesktopRegistry, 'describe'>; reporter: ErrorReporter; observeEvalEvent?: ObserveEvalEvent;
}): BindChatActivity {
  const report = ({ operation, error }: { operation: string; error: unknown }) => reporter.record({ operation, step: operation, error });
  return ({ eventLog, observeStartup, forgetStartup, observePhone }) => {
    const audit = bindCommandActivity({ activity, registry, report, resolveCommandId,
      viewOnly: viewOnlyCommands, agentForRun: (id) => activityLog.agentForRun(id) });
    const activityLog = bindRunActivity({ eventLog, activity, report, isStepPayload, observeResult: audit.observeResult,
      observeStartup, forgetStartup, observeEvalEvent, observePhone });
    return { audit, activityLog, report, setUnavailable: (tools) => activity.setUnavailable([...tools]), gapToolId: gapListDescriptor.id };
  };
}
