import { CHANGED, revisionBinding, CommandRefusal, type Target } from '@difm/commands';
import { taskInterruptionCopy } from '../core/task-runner-i18n.ts';
import { taskRunWaitMessage } from '../core/readiness.ts';
import { catalogTaskCopy } from '../core/failure-copy.ts';
import type { TaskChatRun, TaskPlugins } from '../core/ports.ts';
import { buildTaskPrompt } from '../core/task-runner-context.ts';
import { command, jsonOutput, type TaskCommandCaller as CommandCaller, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import { defaultBrowserAccess, pluginMessage, redactSecrets, type BrowserAccess } from '@difm/contracts';
import type { Claim } from '@difm/contracts';
import { agentSelectionInput, type AgentSelection } from '@difm/contracts';
import { type ChatFailureReporter } from '@difm/contracts';
import { taskRunInput, taskRunRefreshInput, taskRunReviewInput } from '@difm/contracts';
import type { z } from 'zod';

import type { TaskService } from '../adapters/tasks/service.ts';

const taskEngines = ['codex', 'claude'] as const;
export const supportsTaskRuns = (id: string) => taskEngines.some((engine) => engine === id);
type RunInput = z.output<typeof taskRunInput>;

type Ports = { tasks: TaskService; packages: TaskPlugins; ready: Promise<TaskChatRun>; selected: () => AgentSelection | null; available: () => readonly { id: string; available: boolean }[]; validateSelection: (input: unknown) => AgentSelection | null; report?: ChatFailureReporter;
  /** For approval cards: engines and models by the names the pickers show, and the person's language. */
  listAgents?: () => Promise<readonly { id: string; name: string; models: readonly { id: string; label: string }[] }[]>;
  locale?: () => string;
  /** Called after a run settles (not on shutdown), so a goal can check the outcome. */
  afterRun?: (claim: Claim) => void;
  onStart?: (claim: Claim) => void;
  /** Hands the owner a way to start a follow-up run with extra instructions; used by goals. */
  exposeContinue?: (continueRun: (input: { id: string; prompt: string }) => Promise<{ attemptId: string } | undefined>) => void };

async function startAgent({ claim, tasks, packages, chat, selection, shutdown, report, browserAccess, extra }: Pick<Ports, 'tasks' | 'packages' | 'report'> & {
  extra?: string; claim: Claim; chat: TaskChatRun; selection: AgentSelection; shutdown: AbortSignal; browserAccess: BrowserAccess;
}) {
  const { runner } = tasks;
  const { host } = chat;
  const { agentId, model, reasoning } = selection;
  const base = await buildTaskPrompt({ id: claim.id, tasks, packages });
  const prompt = extra ? `${base}\n\n${extra}` : base;
  shutdown.throwIfAborted();
  runner.active(claim);
  const { runId } = await host.startTurn({ prompt, agentId }, { model, reasoning, scope: { externalWritesAllowed: false, task: claim, browserAccess } });
  const signal = AbortSignal.any([shutdown, AbortSignal.timeout(10 * 60_000)]);
  try {
    runner.link({ ...claim, runId });
    const { state } = await host.lifecycle.waitForTerminal({ runId }, { signal });
    runner.finish({ ...claim, interrupted: shutdown.aborted || state === 'cancelled',
      notes: shutdown.aborted ? taskInterruptionCopy.closed : state === 'succeeded' ? 'The agent ended before recording the step outcome.' : 'The agent stopped before completing this step.' });
  } catch (error) {
    try {
      if (!signal.aborted) throw error;
      runner.finish({ ...claim, interrupted: true, notes: shutdown.aborted ? taskInterruptionCopy.closed : 'The task run timed out.' });
    } finally {
      await host.lifecycle.cancel({ runId, reason: catalogTaskCopy('runCancel') }).catch((error: unknown) => report?.({ operation: 'taskRun.cancel', error }));
    }
  }
}

function bindStart({ tasks, packages, report, afterRun, onStart }: Pick<Ports, 'tasks' | 'packages' | 'report' | 'afterRun' | 'onStart'>) {
  const shutdown = new AbortController();
  const pending = new Set<Promise<void>>();
  const launch = (input: RunInput, chat: TaskChatRun, selection: AgentSelection, actor: CommandCaller['actor'], extra?: string) => {
    shutdown.signal.throwIfAborted();
    const { task } = tasks.detail(input);
    requireReadyTask(task, actor);
    const browserAccess = input.browserAccess ?? task.browserAccess ?? defaultBrowserAccess;
    if (input.browserAccess) tasks.setBrowserAccess({ id: input.id, browserAccess, actor });
    const claim = tasks.runner.start({ id: input.id, engine: selection.agentId, actor });
    if (claim.state === 'running') {
      try { onStart?.(claim); } catch (error) { report?.({ operation: 'taskRun.onStart', error }); }
      const running: Promise<void> = startAgent({ claim, tasks, packages, chat, selection, shutdown: shutdown.signal, report, browserAccess, extra }).catch((error: unknown) => {
        report?.({ operation: 'taskRun.start', error });
        tasks.runner.finish({ ...claim, interrupted: shutdown.signal.aborted, notes: 'The task run could not start or settle. Check the selected agent and plugin.' });
      }).catch((error: unknown) => { report?.({ operation: 'taskRun.settle', error }); }).finally(() => {
        pending.delete(running);
        if (!shutdown.signal.aborted) try { afterRun?.(claim); } catch (error) { report?.({ operation: 'taskRun.afterRun', error }); }
      });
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
    if (!agentId || !installed(agentId)) throw new CommandRefusal('INPUT', 'Choose an installed Codex or Claude engine from chat.agents to run a task.');
    const inherited = current?.agentId === agentId && input.model === undefined ? current : { agentId };
    const selection = validateSelection({ ...inherited, ...modelOverride(input.model) });
    if (!selection) throw new CommandRefusal('INPUT', 'Choose a supported engine and model.');
    return selection;
  };
}

function readCurrent(tasks: TaskService, { id }: { id: string }, { actor }: CommandCaller) {
  tasks.typeFor({ id, actor });
  return tasks.detail({ id });
}

function requireReadyTask(task: ReturnType<TaskService['detail']>['task'], actor: CommandCaller['actor']) {
  const waiting = taskRunWaitMessage(task, actor);
  if (waiting) throw new CommandRefusal('INPUT', waiting);
  return task;
}

function readStartable(tasks: TaskService, input: RunInput, caller: CommandCaller) {
  const detail = readCurrent(tasks, input, caller);
  requireReadyTask(detail.task, caller.actor);
  return detail;
}

function reviewedRun(targets: readonly Target[] | undefined, read: () => readonly Target[]) {
  const expected = targets ?? read();
  const engine = expected.find(({ kind }) => kind === 'task-engine');
  if (!engine) throw new CommandRefusal(CHANGED);
  const selection = agentSelectionInput.parse(JSON.parse(engine.version));
  const recheck = () => {
    try {
      const current = read();
      if (expected.length === current.length && expected.every(({ kind, id, version }) =>
        current.some((target) => target.kind === kind && target.id === id && target.version === version))) return;
    } catch (cause) {
      throw new CommandRefusal(CHANGED, undefined, { cause });
    }
    throw new CommandRefusal(CHANGED);
  };
  return { selection, recheck };
}

function engineTarget(selection: AgentSelection) {
  return { kind: 'task-engine', id: selection.agentId, version: JSON.stringify(selection) };
}

function modelRow(model: string | undefined, models: readonly { id: string; label: string }[] = []) {
  if (!model || model === 'default') return { label: 'Model for this run', value: 'Engine default', translateValue: true };
  return { label: 'Model for this run', value: models.find(({ id }) => id === model)?.label ?? model };
}

async function engineRows({ agentId, model }: AgentSelection, listAgents: Ports['listAgents']) {
  const engine = (await listAgents?.())?.find(({ id }) => id === agentId);
  return [{ label: 'Engine for this run', value: engine?.name ?? agentId }, modelRow(model, engine?.models)];
}

function registerStart(registry: DesktopRegistry, { tasks, ready, listAgents }: Ports, launch: ReturnType<typeof bindStart>['launch'], select: ReturnType<typeof bindSelection>) {
  const revision = (input: RunInput, caller: CommandCaller) => [
    { kind: 'task', id: input.id, version: JSON.stringify(readStartable(tasks, input, caller)) },
    engineTarget(select(input)),
  ];
  registry.register(command({ output: jsonOutput, id: 'task.run', approvalCopy: { title: 'Run this task?', summary: 'An assistant engine starts working on the task’s next step in the background.', actionVerb: 'Run task' }, description: 'Start the next step of a task using an installed Codex or Claude engine with approval.\nUse when: launching a task run (optionally overriding agentId/model for this run only or updating saved browserAccess).\nDon\'t use when: reviewing or approving an existing task review checkpoint — use taskRun.review instead; refreshing an expired review — use taskRun.refresh instead; or inspecting task details and browserAccess — use task.get instead.\nArguments: id (task ID from task.get), optional agentId ("codex" | "claude"), optional model (or "default"), and optional browserAccess ("read-only" | "full" | "none") per taskRunInput.\nReturns: {id, attemptId, state, agentId, model} for the started claim.\nSide effects: Prompts for external approval (including renderer approval), optionally updates saved task browserAccess, and starts an asynchronous background agent run (10-minute timeout).\nFails when: The caller is an agent and an unfinished prerequisite blocks the task (INPUT); no installed Codex/Claude engine or supported model is available, engine became unavailable, or input is invalid (INPUT); task or engine changed during approval (CHANGED); approval is declined/cancelled (CommandApprovalError); or undo is running (BUSY).\nKeywords: run task, start task step, execute playbook. Examples: "Run the next step of this task with Claude"; "Start this task with read-only browser access."',
    input: taskRunInput, risk: 'external', approvalBinding: revisionBinding('1', 'task.run', taskRunInput, revision), requiresRendererApproval: true,
    selectBrowserAccess: (input, browserAccess) => ({ ...input, browserAccess }),
    approval: async (input, caller) => {
      const selection = select(input);
      const { task } = readStartable(tasks, input, caller);
      return { title: 'Run task', detail: redactSecrets({ input: task.title }), rows: await engineRows(selection, listAgents),
        confirmLabel: 'Run task', browserAccess: input.browserAccess ?? task.browserAccess ?? defaultBrowserAccess };
    },
    apply: async (input, caller, targets) => {
      const { selection, recheck } = reviewedRun(targets, () => revision(input, caller));
      const chat = await ready;
      caller.signal?.throwIfAborted();
      readStartable(tasks, input, caller);
      recheck();
      if (!chat.isAgentInstalled({ id: selection.agentId })) throw new CommandRefusal('INPUT', 'The selected engine is no longer available.');
      return launch(input, chat, selection, caller.actor);
    } }));
}

// The words on the review buttons of the task page.
const decisionNames = { approve: 'Approve and continue', reject: 'Reject', edit: 'Edit and continue' } as const;

/** A draft's kind as the task page words it: the task type's plugin text, else as saved. */
function draftNames(tasks: TaskService, typeId: string, locale: Ports['locale']) {
  const catalogs = tasks.types.list().find(({ id }) => id === typeId)?.i18n;
  return (kind: string) => pluginMessage(catalogs, locale?.() ?? 'en', kind) ?? kind;
}

function registerReviews(registry: DesktopRegistry, { tasks, ready, locale }: Ports, launch: ReturnType<typeof bindStart>['launch'], select: ReturnType<typeof bindSelection>) {
  const { runner } = tasks;
  const review = ({ id, approvalId }: { id: string; approvalId: string }, caller: CommandCaller) => {
    const detail = readCurrent(tasks, { id }, caller);
    if (detail.execution.review?.approvalId !== approvalId) throw new CommandRefusal('INPUT', 'This review has changed. Use task.get for the current approval ID, then call taskRun.refresh.');
    return detail;
  };
  registry.register(command({ output: jsonOutput, id: 'taskRun.refresh', description: 'Refresh an existing task review checkpoint and return its current approval ID and expiration.\nUse when: renewing an active or expiring task review before calling taskRun.review.\nDon\'t use when: approving, rejecting, or editing drafts on a review — use taskRun.review instead; or starting a new task run — use task.run instead.\nArguments: id (task ID) and approvalId (current review approval ID from task.get) per taskRunRefreshInput.\nReturns: Updated task runner view containing the refreshed approval ID and expiration.\nSide effects: Extends/refreshes the existing task review window; does not approve, reject, or resume execution.\nFails when: Review approvalId no longer matches the current review or input is invalid (INPUT), or undo is running (BUSY).\nKeywords: refresh task review, renew approval, extend review. Examples: "Refresh the pending review on this task"; "Check and renew the approval ID for my task review."',
    input: taskRunRefreshInput, risk: 'local-reversible', apply: (input, caller) => {
      review(input, caller);
      runner.refresh(input);
      return runner.view(input);
    } }));
  const resumeTarget = (input: RunInput, caller: CommandCaller) => {
    readStartable(tasks, input, caller);
    return engineTarget(select(input));
  };
  const revision = (input: z.output<typeof taskRunReviewInput>, caller: CommandCaller) => [
    { kind: 'task-review', id: input.approvalId, version: JSON.stringify(review(input, caller)) },
    ...(input.decision === 'reject' ? [] : [resumeTarget(input, caller)]),
  ];
  registry.register(command({ output: jsonOutput, id: 'taskRun.review', approvalCopy: { title: 'Confirm this review?', summary: 'Records your decision on the drafts. Unless you reject, the task carries on with its next step.', actionVerb: 'Confirm decision' }, description: 'Approve, reject, or edit drafts and continue a pending task review checkpoint.\nUse when: resolving a paused task review using the exact approvalId and draft artifact IDs from task.get.\nDon\'t use when: only refreshing an expiring review — use taskRun.refresh instead; or launching a task that is not waiting on a review — use task.run instead.\nArguments: id (task ID), approvalId (exact current review ID from task.get), decision ("approve" | "reject" | "edit"), optional edits (array of {id, content} for decision "edit"), and optional agentId/model per taskRunReviewInput.\nReturns: For "reject", the updated runner view; for "approve" or "edit", {id, attemptId, state, agentId, model} for the resumed run.\nSide effects: Prompts for external approval when called by an agent, records the review decision (and draft edits), and launches the next run step unless rejected.\nFails when: Review changed/approvalId mismatches or selected engine is unavailable (INPUT); task review or engine changed during approval (CHANGED); approval is declined/cancelled (CommandApprovalError); or undo is running (BUSY).\nKeywords: approve task review, reject draft, continue task run. Examples: "Approve this task draft and continue the run"; "Reject the pending review on this task."',
    input: taskRunReviewInput, risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external', approvalBinding: revisionBinding('1', 'taskRun.review', taskRunReviewInput, revision),
    approval: (input, caller) => {
      const detail = review(input, caller);
      const nameOf = draftNames(tasks, detail.task.typeId, locale);
      const edits = input.decision === 'edit' ? input.edits.map(({ id, content }) => {
        const draft = detail.artifacts.find((artifact) => artifact.id === id);
        return (draft ? nameOf(draft.kind) : id) + '\n' + content;
      }) : detail.artifacts.filter(({ state }) => state === 'draft').map(({ kind, content }) => nameOf(kind) + '\n' + content);
      return { title: 'Review task run', detail: redactSecrets({ input: [detail.task.title, ...edits].join('\n\n') }),
        rows: [{ label: 'Decision', value: decisionNames[input.decision], translateValue: true }], confirmLabel: 'Confirm decision' };
    },
    apply: async (input, caller, targets) => {
      const requireCurrent = caller.actor === 'agent';
      if (input.decision === 'reject') {
        review(input, caller);
        runner.decide({ ...input, requireCurrent });
        return runner.view(input);
      }
      const { selection, recheck } = reviewedRun(targets, () => revision(input, caller));
      const chat = await ready;
      caller.signal?.throwIfAborted();
      readStartable(tasks, input, caller);
      recheck();
      if (!chat.isAgentInstalled({ id: selection.agentId })) throw new CommandRefusal('INPUT', 'The selected engine is no longer available.');
      runner.decide({ ...input, requireCurrent });
      return launch(input, chat, selection, caller.actor);
    } }));
}

function bindContinue(ports: Ports, launch: ReturnType<typeof bindStart>['launch'], select: ReturnType<typeof bindSelection>) {
  ports.exposeContinue?.(async ({ id, prompt }) => {
    const chat = await ports.ready;
    const selection = select({ id });
    if (!chat.isAgentInstalled({ id: selection.agentId })) return undefined;
    const { attemptId } = launch({ id }, chat, selection, 'agent', prompt);
    return { attemptId };
  });
}

export function registerTaskRunner({ registry, ...ports }: Ports & { registry: DesktopRegistry }) {
  const { launch, drain } = bindStart(ports);
  const select = bindSelection(ports);
  bindContinue(ports, launch, select);
  registerStart(registry, ports, launch, select);
  registerReviews(registry, ports, launch, select);
  return drain;
}
