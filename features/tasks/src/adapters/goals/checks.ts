import type { GoalCheck, GoalSubject } from '@difm/contracts';

export type CheckOutcome = { passed: boolean | null; summary: string; evidence: Record<string, unknown> };
export type GoalCreator = { goalId: string; scope: string; subject: GoalSubject };
export type TaskFacts = { status: string; steps: readonly { state: string }[]; drafts: readonly { state: string }[] };
export type CommandFacts = { risk: string; uiOnly?: boolean; background?: boolean };

export type CheckPorts = {
  task: (taskId: string) => TaskFacts | null;
  describe: (commandId: string) => CommandFacts | null;
  /** Runs with the goal creator's scope, never a wider one. */
  invoke: (commandId: string, input: Record<string, unknown>, creator: GoalCreator) => Promise<unknown>;
  confirmed?: (goalId: string, index: number) => boolean;
};

const clip = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined').slice(0, 200);

/** Reads one dotted path such as `fields[0].completed`. Missing paths give undefined. */
export function readPath(value: unknown, path: string): unknown {
  let current = value;
  for (const part of path.split(/[.[\]]/u).filter(Boolean)) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function commandRefusal(facts: CommandFacts | null): string | undefined {
  if (!facts) return 'That command is not available.';
  if (facts.risk !== 'read') return 'Only read commands can be used as checks.';
  if (facts.uiOnly || facts.background) return 'That command cannot be used as a check.';
}

function matches({ op, value }: { op: 'truthy' | 'falsy' | 'equals' | 'gte'; value?: string | number | boolean }, actual: unknown) {
  if (op === 'truthy') return Boolean(actual);
  if (op === 'falsy') return !actual;
  if (op === 'equals') return actual === value;
  return typeof actual === 'number' && typeof value === 'number' && actual >= value;
}

type CommandCheck = Extract<GoalCheck, { kind: 'command' }>;

export function createGoalChecks(ports: CheckPorts) {
  const taskCheck = (check: Exclude<GoalCheck, CommandCheck | { kind: 'user-confirms' }>): CheckOutcome => {
    const facts = ports.task(check.taskId);
    if (!facts) return { passed: null, summary: 'The task is unavailable.', evidence: { taskId: check.taskId } };
    if (check.kind === 'task.done') return { passed: facts.status === 'done', summary: `Task status: ${facts.status}`, evidence: { status: facts.status } };
    if (check.kind === 'task.steps_done') {
      const done = facts.steps.filter(({ state }) => state === 'done').length;
      return { passed: facts.steps.length > 0 && done === facts.steps.length, summary: `${done} of ${facts.steps.length} steps done`, evidence: { done, total: facts.steps.length } };
    }
    const approved = facts.drafts.some(({ state }) => state === 'approved');
    const waiting = facts.drafts.filter(({ state }) => state === 'draft').length;
    return { passed: approved && waiting === 0, summary: approved ? `Draft approved, ${waiting} waiting` : 'No draft approved yet', evidence: { approved, waiting } };
  };
  const commandCheck = async (check: CommandCheck, creator: GoalCreator): Promise<CheckOutcome> => {
    // A plugin can change after the goal was set, so the guard runs on every evaluation.
    const refusal = commandRefusal(ports.describe(check.commandId));
    if (refusal) return { passed: null, summary: refusal, evidence: { commandId: check.commandId } };
    try {
      const output = await ports.invoke(check.commandId, check.input, creator);
      const actual = readPath(output, check.expect.path);
      const passed = matches(check.expect, actual);
      return { passed, summary: `${check.label}: ${passed ? 'yes' : 'not yet'}`, evidence: { path: check.expect.path, value: clip(actual) } };
    } catch (error) {
      return { passed: null, summary: `Could not run the check: ${error instanceof Error ? error.message : 'failed'}`.slice(0, 200), evidence: { commandId: check.commandId } };
    }
  };
  return {
    validate: (check: GoalCheck) => check.kind === 'command' ? commandRefusal(ports.describe(check.commandId)) : undefined,
    run: async (check: GoalCheck, creator: GoalCreator, index: number): Promise<CheckOutcome> => {
      if (check.kind === 'command') return commandCheck(check, creator);
      if (check.kind === 'user-confirms') {
        const passed = ports.confirmed?.(creator.goalId, index) ?? false;
        return { passed, summary: `${check.label}: ${passed ? 'confirmed' : 'waiting for you'}`, evidence: { confirmed: passed } };
      }
      return taskCheck(check);
    },
  };
}
export type GoalChecks = ReturnType<typeof createGoalChecks>;
