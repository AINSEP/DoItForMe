import { revisionBinding, CommandRefusal } from '@difm/commands';
import { goalCheckKindsInput, goalClaimInput, goalGetInput, goalIdInput, goalListInput, goalMarkDoneInput, goalResumeInput, goalSetCommandInput,
  type GoalSubject } from '@difm/contracts';
import type { z } from 'zod';
import { GoalRefusal, type GoalEngine } from '../adapters/goals/engine.ts';
import { command, jsonOutput, type TaskCommandCaller, type TaskCommandSink } from './shared.ts';

export type GoalCommandPorts = {
  registry: TaskCommandSink;
  engine: GoalEngine;
  /** Read commands a goal can use as a check: risk read, not UI-only or background. */
  readCommands: (search?: string) => readonly { id: string; description: string }[];
};

const checkKinds = [
  { kind: 'task.done', input: { taskId: 'task id' }, meaning: 'The task status is done.' },
  { kind: 'task.steps_done', input: { taskId: 'task id' }, meaning: 'Every step of the task is done.' },
  { kind: 'task.draft_approved', input: { taskId: 'task id' }, meaning: 'The task draft is approved.' },
  { kind: 'command', input: { commandId: 'a read command id', input: 'its input', expect: { path: 'dotted path into the output', op: 'truthy | falsy | equals | gte', value: 'for equals and gte' }, label: 'short label' },
    meaning: 'Runs a read command and tests one value of its output.' },
  { kind: 'user-confirms', input: { label: 'short label' }, meaning: 'Passes only after a person clicks Mark done.' },
];

const guarded = async <T,>(work: () => T | Promise<T>) => {
  try { return await work(); } catch (error) {
    if (error instanceof GoalRefusal) throw new CommandRefusal('INPUT', error.message);
    throw error;
  }
};

function subjectFor(input: z.output<typeof goalSetCommandInput>['subject'], caller: TaskCommandCaller): GoalSubject {
  if (input.kind === 'task') return input;
  const conversationId = input.conversationId ?? (caller.chatScope as { libraryChatId?: string } | undefined)?.libraryChatId;
  if (!conversationId) throw new CommandRefusal('INPUT', 'Give the conversationId of the chat for this goal.');
  return { kind: 'chat', conversationId };
}

function registerReads({ registry, engine, readCommands }: GoalCommandPorts) {
  registry.register(command({ id: 'goal.checkKinds', output: jsonOutput, input: goalCheckKindsInput, risk: 'read',
    description: 'List the check kinds a goal can use, their input shapes, and the read commands usable as command checks. Read this before goal.set.',
    apply: ({ search }) => ({ kinds: checkKinds, readCommands: readCommands(search).slice(0, 25) }) }));
  registry.register(command({ id: 'goal.get', output: jsonOutput, input: goalGetInput, risk: 'read',
    description: 'Read one goal: state, tries used and left, each check with its latest result, and why it stopped. Pass goalId or a subject.',
    apply: (input) => guarded(() => engine.find(input)) }));
  registry.register(command({ id: 'goal.list', output: jsonOutput, input: goalListInput, risk: 'read',
    description: 'List goals, newest first, optionally by state or subject kind.', apply: (input) => ({ goals: engine.list(input) }) }));
}

function registerWrites({ registry, engine }: GoalCommandPorts) {
  registry.register(command({ id: 'goal.set', output: jsonOutput, input: goalSetCommandInput, risk: 'local-reversible',
    description: 'Set a done-or-not goal on a task or chat: the objective, 1 to 5 typed checks, and maxAttempts (counts the current try; default 3). After each try the checks run and, if not met and tries remain, one more try starts. Use for "keep trying until...". Read goal.checkKinds first. To replace a live goal pass expectedRevision from goal.get.',
    apply: ({ subject, expectedRevision, ...rest }, caller) => guarded(() => engine.set({ ...rest, subject: subjectFor(subject, caller) },
      { caller: caller.actor, scope: caller.scope, expectedRevision })) }));
  registry.register(command({ id: 'goal.check', output: jsonOutput, input: goalIdInput, risk: 'local-reversible',
    description: 'Run the goal checks now and store the evidence. Spends no tries and never starts a new try; marks the goal met if every check passes.',
    apply: ({ goalId }) => guarded(() => engine.check(goalId)) }));
  registry.register(command({ id: 'goal.resume', output: jsonOutput, input: goalResumeInput, risk: 'local-reversible',
    approvalBinding: revisionBinding('1', 'goal.resume', goalResumeInput, ({ goalId }) => String(engine.view(goalId).revision)),
    // Extra tries can launch another engine run. Require consent on every agent transport.
    agentNeedsPerson: ({ addAttempts }) => addAttempts > 0,
    // Preparation precedes the approval card. A refused budget change must never ask for consent.
    riskFor: ({ goalId, addAttempts, expectedRevision }) => {
      if (!addAttempts) return 'local-reversible';
      try { engine.checkResume(goalId, expectedRevision); } catch (error) {
        if (error instanceof GoalRefusal) throw new CommandRefusal('INPUT', error.message);
        throw error;
      }
      return 'external';
    },
    approvalCopy: { title: 'Give this goal more tries', summary: 'Each extra try runs the task again with its engine, which can act outside the app.', actionVerb: 'Add tries' },
    description: 'Continue a blocked or exhausted goal. addAttempts (0 to 5) raises the try budget and needs approval. Pass expectedRevision from goal.get.',
    apply: ({ goalId, ...rest }) => guarded(() => engine.resume(goalId, rest)) }));
  registry.register(command({ id: 'goal.cancel', output: jsonOutput, input: goalIdInput, risk: 'local-reversible',
    description: 'Cancel a goal. A try that is already running keeps going; no further try starts.', apply: ({ goalId }) => guarded(() => engine.cancel(goalId)) }));
  registry.register(command({ id: 'goal.markDone', output: jsonOutput, input: goalMarkDoneInput, risk: 'local-reversible', agentNeedsPerson: true,
    approvalBinding: revisionBinding('1', 'goal.markDone', goalMarkDoneInput, ({ goalId }) => JSON.stringify(engine.view(goalId))),
    approvalCopy: { title: 'Mark this goal check done', summary: 'You confirm this check is satisfied. The goal is met once every check passes.', actionVerb: 'Mark done' },
    description: 'Confirm a user-confirms check. You may ask for it; the person clicks Mark done on the card.',
    apply: ({ goalId, checkIndex }) => guarded(() => engine.markDone(goalId, checkIndex)) }));
  registry.register(command({ id: 'goal.claimContinuation', output: jsonOutput, input: goalClaimInput, risk: 'local-reversible', uiOnly: true,
    description: 'Renderer only: the window showing a chat claims the next goal try and receives the follow-up message to send.',
    apply: ({ goalId, attemptNo }, caller) => guarded(() => engine.claimContinuation(goalId, attemptNo, caller.scope)) }));
}

export function registerGoalCommands(ports: GoalCommandPorts) {
  registerReads(ports);
  registerWrites(ports);
}
