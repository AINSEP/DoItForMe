import { jsonOutput, command } from '../../../main/commands/actions.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from '../../../main/commands/service.ts';
import { redactError, redactSecrets } from '../../../contracts/redaction.ts';
import type { Claim } from '@difm/tasks';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { AgentSelection } from '../../../contracts/bridge.ts';
import { taskExecutionChannel, taskExecutionInput } from '../../../contracts/task-execution.ts';
import { taskRunInput, taskRunRefreshInput, taskRunReviewInput } from '../contracts/index.ts';
import type { z } from 'zod';

import type { DesktopChat } from '../../../main/desktop-chat-main.ts';
import type { PluginPackages } from '../../../main/plugins/packages.ts';
import { buildTaskPrompt } from '../../../main/task-runner-context.ts';
import type { TaskService } from '../../../main/tasks/service.ts';

const taskEngines = ['codex', 'claude'] as const;
export const supportsTaskRuns = (id: string) => taskEngines.some((engine) => engine === id);
type RunInput = z.output<typeof taskRunInput>;

type Ports = { tasks: TaskService; packages: PluginPackages; ready: Promise<DesktopChat>; selected: () => AgentSelection | null; available: () => readonly { id: string; available: boolean }[]; validateSelection: (input: unknown) => AgentSelection | null };

async function startAgent({ claim, tasks, packages, chat, selection, shutdown }: Pick<Ports, 'tasks' | 'packages'> & {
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

function bindStart({ tasks, packages }: Pick<Ports, 'tasks' | 'packages'>) {
  const shutdown = new AbortController();
  const pending = new Set<Promise<void>>();
  const launch = (input: RunInput, chat: DesktopChat, selection: AgentSelection) => {
    shutdown.signal.throwIfAborted();
    const claim = tasks.runner.start({ id: input.id, engine: selection.agentId });
    if (claim.state === 'running') {
      const running: Promise<void> = startAgent({ claim, tasks, packages, chat, selection, shutdown: shutdown.signal }).catch(() => {
        tasks.runner.finish({ ...claim, interrupted: shutdown.signal.aborted, notes: 'The task run could not start or settle. Check the selected agent and plugin.' });
      }).catch((error: unknown) => console.error('[difm] Could not settle task attempt', redactError(error))).finally(() => { pending.delete(running); });
      pending.add(running);
    }
    return { id: claim.id, attemptId: claim.attemptId, state: claim.state, agentId: selection.agentId, model: selection.model ?? null };
  };
  const drain = async () => {
    shutdown.abort();
    await Promise.allSettled(pending);
  };
  return { launch, drain };
}

const modelOverride = (model: string | undefined) => model && model !== 'default' ? { model } : {};

function bindSelection({ selected, available, validateSelection }: Pick<Ports, 'selected' | 'available' | 'validateSelection'>) {
  const installed = (id: string) => supportsTaskRuns(id) && available().some((engine) => engine.id === id && engine.available);
  return (input: RunInput) => {
    const current = selected();
    const agentId = input.agentId ?? (current && installed(current.agentId) ? current.agentId : taskEngines.find(installed));
    if (!agentId || !installed(agentId)) throw new Error('Choose an installed Codex or Claude engine from chat.agents to run a task.');
    const inherited = current?.agentId === agentId && input.model === undefined ? current : { agentId };
    const selection = validateSelection({ ...inherited, ...modelOverride(input.model) });
    if (!selection) throw new Error('Choose a supported engine and model.');
    return selection;
  };
}

function readCurrent(tasks: TaskService, { id }: { id: string }, { actor }: CommandCaller) {
  tasks.typeFor({ id, actor });
  return tasks.detail({ id });
}

function registerStart(registry: DesktopRegistry, { tasks, ready }: Ports, launch: ReturnType<typeof bindStart>['launch'], select: ReturnType<typeof bindSelection>) {
  const revision = (input: RunInput, caller: CommandCaller) => JSON.stringify([readCurrent(tasks, input, caller), select(input)]);
  registry.register(command({ output: jsonOutput, id: 'task.run', description: 'Start the next task step with the reviewed engine and model. The selection applies only to this run.',
    input: taskRunInput, risk: 'external', revision,
    approval: (input, caller) => {
      const { agentId, model } = select(input);
      const { task } = readCurrent(tasks, input, caller);
      return { title: 'Run task', detail: redactSecrets({ input: [task.title, agentId, model ?? 'Engine default'].join('\n') }), confirmLabel: 'Run task' };
    },
    apply: async (input, caller) => {
      const expected = revision(input, caller);
      const chat = await ready;
      caller.signal?.throwIfAborted();
      if (expected !== revision(input, caller)) throw new Error('The task or engine changed before the run could start.');
      const selection = select(input);
      if (!chat.isAgentInstalled({ id: selection.agentId })) throw new Error('The selected engine is no longer available.');
      return launch(input, chat, selection);
    } }));
}

function registerReviews(registry: DesktopRegistry, { tasks, ready }: Ports, launch: ReturnType<typeof bindStart>['launch'], select: ReturnType<typeof bindSelection>) {
  const { runner } = tasks;
  const review = ({ id, approvalId }: { id: string; approvalId: string }, caller: CommandCaller) => {
    const detail = readCurrent(tasks, { id }, caller);
    if (detail.execution.review?.approvalId !== approvalId) throw new Error('This review has changed. Use task.get for the current approval ID, then call taskRun.refresh.');
    return detail;
  };
  registry.register(command({ output: jsonOutput, id: 'taskRun.refresh', description: 'Refresh an existing task review and return its current approval ID and expiration.',
    input: taskRunRefreshInput, risk: 'local-reversible', apply: (input, caller) => {
      review(input, caller);
      runner.refresh(input);
      return runner.view(input);
    } }));
  const revision = (input: z.output<typeof taskRunReviewInput>, caller: CommandCaller) =>
    JSON.stringify([review(input, caller), input.decision === 'reject' ? null : select(input)]);
  registry.register(command({ output: jsonOutput, id: 'taskRun.review', description: 'Approve, reject or edit and continue an exact task review. Read task.get for the current review ID and drafts.',
    input: taskRunReviewInput, risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external', revision,
    approval: (input, caller) => {
      const detail = review(input, caller);
      const edits = input.decision === 'edit' ? input.edits.map(({ id, content }) => {
        const draft = detail.artifacts.find((artifact) => artifact.id === id);
        return (draft?.kind ?? id) + '\n' + content;
      }) : detail.artifacts.filter(({ state }) => state === 'draft').map(({ kind, content }) => kind + '\n' + content);
      return { title: 'Review task run', detail: redactSecrets({ input: [detail.task.title, input.decision, ...edits].join('\n\n') }), confirmLabel: 'Confirm decision' };
    },
    apply: async (input, caller) => {
      const requireCurrent = caller.actor === 'agent';
      if (input.decision === 'reject') {
        review(input, caller);
        runner.decide({ ...input, requireCurrent });
        return runner.view(input);
      }
      const expected = revision(input, caller);
      const chat = await ready;
      caller.signal?.throwIfAborted();
      if (expected !== revision(input, caller)) throw new Error('The review or engine changed before the run could continue.');
      const selection = select(input);
      if (!chat.isAgentInstalled({ id: selection.agentId })) throw new Error('The selected engine is no longer available.');
      runner.decide({ ...input, requireCurrent });
      return launch(input, chat, selection);
    } }));
}

export function registerTaskRunnerIpc({ ipcMain, assertSender, registry, ...ports }: Ports & {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { launch, drain } = bindStart(ports);
  const select = bindSelection(ports);
  registerStart(registry, ports, launch, select);
  registerReviews(registry, ports, launch, select);
  ipcMain.handle(taskExecutionChannel, async (event, input: unknown) => {
    assertSender({ event });
    const { action, ...target } = taskExecutionInput.parse(input);
    if (action === 'run') return registry.invoke('task.run', target, userCall());
    if (action === 'refresh') return registry.invoke('taskRun.refresh', target, userCall());
    return registry.invoke('taskRun.review', { ...target, decision: action }, userCall());
  });
  return drain;
}
