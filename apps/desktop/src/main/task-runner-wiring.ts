import { registerAction } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import { redactError } from '../contracts/redaction.ts';
import type { Claim } from '@difm/tasks';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { AgentSelection } from '../contracts/bridge.ts';
import { taskExecutionChannel, taskExecutionInput } from '../contracts/task-execution.ts';
import { usesScopedChatMcp } from './desktop-agent-turn-policy.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import type { PluginPackages } from './plugins/packages.ts';
import { buildTaskPrompt } from './task-runner-context.ts';
import type { TaskService } from './tasks/service.ts';

type Ports = { tasks: TaskService; packages: PluginPackages; ready: Promise<DesktopChat>; selected: () => AgentSelection | null };

async function startAgent({ claim, tasks, packages, chat, selection, shutdown }: Omit<Ports, 'ready' | 'selected'> & {
  claim: Claim; chat: DesktopChat; selection: AgentSelection; shutdown: AbortSignal;
}) {
  const { runner } = tasks;
  const { host } = chat;
  const { agentId, model, reasoning } = selection;
  const prompt = await buildTaskPrompt({ id: claim.id, tasks, packages });
  shutdown.throwIfAborted();
  runner.active(claim);
  const { runId } = await host.startTurn({ prompt, agentId }, { model, reasoning, scope: { externalWritesAllowed: false, task: claim } });
  const signal = AbortSignal.any([shutdown, AbortSignal.timeout(10 * 60_000)]);
  try {
    runner.link({ ...claim, runId });
    const { state } = await host.lifecycle.waitForTerminal({ runId }, { signal });
    runner.finish({ ...claim, interrupted: state === 'cancelled',
      notes: state === 'succeeded' ? 'The agent ended before recording the step outcome.' : 'The agent stopped before completing this step.' });
  } catch (error) {
    try {
      if (!signal.aborted) throw error;
      runner.finish({ ...claim, interrupted: true, notes: shutdown.aborted ? 'The app closed during the run.' : 'The task run timed out.' });
    } finally {
      await host.lifecycle.cancel({ runId, reason: 'The task turn ended or could no longer be observed.' }).catch(() => {});
    }
  }
}

function bindStart({ tasks, packages, ready, selected }: Ports) {
  const shutdown = new AbortController();
  const pending = new Set<Promise<void>>();
  const start = async ({ id }: { id: string }) => {
    const selection = selected() ?? { agentId: 'codex' };
    if (!usesScopedChatMcp({ id: selection.agentId })) throw new Error('Choose Codex or Claude in the assistant picker to run a task.');
    const chat = await ready;
    shutdown.signal.throwIfAborted();
    if (!chat.isAgentInstalled({ id: selection.agentId })) throw new Error('The selected agent is unavailable. Check the assistant picker.');
    const claim = tasks.runner.start({ id, engine: selection.agentId });
    if (claim.state !== 'running') return;
    const running: Promise<void> = startAgent({ claim, tasks, packages, chat, selection, shutdown: shutdown.signal }).catch(() => {
      tasks.runner.finish({ ...claim, interrupted: shutdown.signal.aborted, notes: 'The task run could not start or settle. Check the selected agent and plugin.' });
    }).catch((error: unknown) => console.error('[difm] Could not settle task attempt', redactError(error))).finally(() => { pending.delete(running); });
    pending.add(running);
  };
  const drain = async () => {
    shutdown.abort();
    await Promise.allSettled(pending);
  };
  return { start, drain };
}

export function registerTaskRunnerIpc({ ipcMain, assertSender, registry, ...ports }: Ports & {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { runner } = ports.tasks;
  const { start, drain } = bindStart(ports);
  const [runInput, refreshInput, ...decisions] = taskExecutionInput.options;
  registerAction(registry, { id: 'task.run', description: 'Run the next task step with the selected assistant.',
    input: runInput, risk: 'external', uiOnly: true, revision: ({ id }) => JSON.stringify(ports.tasks.detail({ id })), apply: start });
  registerAction(registry, { id: 'taskRun.refresh', description: 'Refresh a task review awaiting the user.',
    input: refreshInput, risk: 'local-reversible', uiOnly: true, apply: runner.refresh });
  for (const input of decisions) {
    const action = input.shape.action.value;
    registerAction(registry, { id: 'taskRun.' + action, description: 'Record the user’s decision on a reviewed task step.',
      input, risk: 'local-reversible', uiOnly: true, apply: async (request) => {
        runner.decide({ ...request, decision: action });
        if (action !== 'reject') await start({ id: request.id });
      } });
  }
  ipcMain.handle(taskExecutionChannel, async (event, input: unknown) => {
    assertSender({ event });
    const request = taskExecutionInput.parse(input);
    await registry.invoke(request.action === 'run' ? 'task.run' : 'taskRun.' + request.action, request, userCall());
  });
  return drain;
}
