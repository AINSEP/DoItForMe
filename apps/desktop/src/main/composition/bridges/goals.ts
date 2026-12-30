import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { TASK_CHANNELS, type GoalStopReason } from '@difm/contracts';
import { taskReadiness } from '@difm/tasks';
import { createGoalChecks, createGoalEngine, createGoalStore, type GoalRow } from '@difm/tasks/adapters';
import { registerGoalCommands } from '@difm/tasks/tools';
import type { DesktopRegistry } from '../../commands/service.ts';
import type { TaskService } from './tasks-persistence.ts';

type Notifications = { service: { enqueue: (input: { event: never; channels: string[] }) => unknown }; wake: () => void };
type ContinueRun = (input: { id: string; prompt: string }) => Promise<{ attemptId: string } | undefined>;

const expireEveryMs = 5_000;
type Report = (input: { operation: string; error: unknown }) => void;
const taskExists = (tasks: TaskService, id: string, report?: Report) => {
  try { return Boolean(tasks.detail({ id })); } catch (error) { report?.({ operation: 'goals.taskExists', error }); return false; }
};

type Deps = {
  db: DatabaseSync; registry: DesktopRegistry; tasks: TaskService; notifications: Notifications;
  publishChange: (input: { channel: string }) => void; report?: (input: { operation: string; error: unknown }) => void;
};

function buildChecks({ registry, tasks, report }: Pick<Deps, 'registry' | 'tasks' | 'report'>) {
  return createGoalChecks({
    task: (taskId) => {
      try {
        const { task, steps, artifacts } = tasks.detail({ id: taskId });
        return { status: task.status, steps, drafts: artifacts };
      } catch (error) { report?.({ operation: 'goals.taskFacts', error }); return null; }
    },
    describe: (commandId) => registry.describe(commandId),
    invoke: (commandId, input, creator) => registry.invoke(commandId, input, {
      actor: 'agent', origin: 'ai-run', scope: creator.scope, turn: randomUUID(),
      // Checks see only the creating chat, never a wider scope.
      ...(creator.subject.kind === 'chat' ? { chatScope: { libraryChatId: creator.subject.conversationId } as never } : {}),
    }),
  });
}

function notifyBlocked({ notifications }: Pick<Deps, 'notifications'>) {
  return ({ goal, reason }: { goal: GoalRow; reason: GoalStopReason }) => {
    const body = reason === 'blocked:no-window' ? 'Open the chat to keep going.' : 'This goal needs you.';
    notifications.service.enqueue({ channels: ['desktop'], event: { id: `goal-blocked:${goal.id}:${goal.revision}`, name: 'task-waiting', at: new Date().toISOString(),
      severity: 'normal', title: goal.objective.slice(0, 80), body, target: { kind: 'inbox' } } as never });
    notifications.wake();
  };
}

function buildEngine(deps: Deps, launchTask: (input: { id: string; prompt: string }) => Promise<{ attemptId: string } | undefined>) {
  const { db, tasks, publishChange } = deps;
  return createGoalEngine({
    store: createGoalStore({ db, now: Date.now }), checks: buildChecks(deps), now: Date.now, newId: randomUUID,
    changed: () => publishChange({ channel: TASK_CHANNELS.changed }), notify: notifyBlocked(deps),
    subjectExists: (subject) => subject.kind === 'chat' || taskExists(tasks, subject.taskId, deps.report),
    pendingApproval: (subject) => subject.kind === 'task' && tasks.detail({ id: subject.taskId }).execution?.review ? 'approval' : null,
    interruptedTaskAttempt: (taskId) => {
      const attempt = tasks.runner.view({ id: taskId }).attempt;
      return attempt?.state === 'interrupted' ? attempt.attemptId : undefined;
    },
    taskWaiting: (id) => !taskReadiness(tasks.detail({ id }).task).ready,
    runningTaskAttempt: (taskId) => {
      const attempt = tasks.runner.view({ id: taskId }).attempt;
      return attempt?.state === 'running' ? attempt.attemptId : undefined;
    },
    launch: { task: async ({ goal, prompt }) => {
      if (goal.subject.kind !== 'task') throw new Error('Only a task goal launches a task run.');
      const started = await launchTask({ id: goal.subject.taskId, prompt });
      if (!started) throw new Error('No engine is available to continue this task.');
      return { taskAttemptId: started.attemptId };
    } },
  });
}

export function bindGoals(deps: Deps) {
  const { registry, report } = deps;
  let continueRun: ContinueRun | undefined;
  const engine = buildEngine(deps, async (input) => {
    if (!continueRun) throw new Error('The task runner is not ready.');
    return continueRun(input);
  });
  registerGoalCommands({ registry, engine, readCommands: (search) => registry.list()
    .filter(({ risk, uiOnly, background, id }) => risk === 'read' && !uiOnly && !background && (!search || id.includes(search.toLowerCase())))
    .slice(0, 60).map(({ id, description }) => ({ id, description })) });
  const guard = (operation: string) => (error: unknown) => { report?.({ operation, error }); };
  const timer = setInterval(() => { try { engine.expireUnclaimed(); } catch (error) { guard('goals.expire')(error); } }, expireEveryMs);
  timer.unref();
  return {
    engine,
    onStart: ({ id, attemptId }: { id: string; attemptId: string }) => { engine.startTask(id, attemptId); },
    afterRun: ({ id, attemptId }: { id: string; attemptId: string }) => {
      const attempt = deps.tasks.runner.view({ id }).attempt;
      if (attempt?.attemptId === attemptId && attempt.state === 'interrupted') engine.interruptTask(id, attemptId);
      else void engine.settled({ kind: 'task', taskId: id }, attemptId).catch(guard('goals.settle'));
    },
    exposeContinue: (run: ContinueRun) => { continueRun = run; void engine.recover().catch(guard('goals.recover')); },
    chatSettled: ({ conversationId }: { conversationId: string }) => { void engine.settled({ kind: 'chat', conversationId }).catch(guard('goals.chat')); },
    stop: () => { clearInterval(timer); },
  };
}
