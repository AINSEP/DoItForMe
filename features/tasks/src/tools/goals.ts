import { revisionBinding, CommandRefusal } from '@difm/commands';
import { goalCheckKindsInput, goalClaimInput, goalGetInput, goalIdInput, goalListInput, goalMarkDoneInput, goalResumeInput, goalSetCommandInput,
  type GoalSubject } from '@difm/contracts';
import type { z } from 'zod';
import { type GoalEngine } from '../adapters/goals/engine.ts';
import { GoalRefusal } from '../core/goal-refusal.ts';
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
    description: 'List the supported goal check kinds, their input shapes, and read commands usable as command checks.\nUse when: Discovering valid check types and available read commands before calling goal.set.\nDon\'t use when: Reading existing goals — use goal.list or goal.get instead; running checks on an existing goal — use goal.check instead.\nArguments: search (optional filter string to narrow the returned readCommands list; up to 25 matching read commands are returned).\nReturns: Object { kinds: [{ kind, input, meaning }], readCommands: [{ id, description }] }.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid arguments, or UNAVAILABLE if disabled.\nKeywords: goal check types, goal criteria, goal read commands. Examples: "What checks can I attach to a goal?"; "Which read commands can verify my goal?".',
    apply: ({ search }) => ({ kinds: checkKinds, readCommands: readCommands(search).slice(0, 25) }) }));
  registry.register(command({ id: 'goal.get', output: jsonOutput, input: goalGetInput, risk: 'read',
    description: 'Read one goal’s state, attempts, revision, checks with latest results, and stop reason.\nUse when: Inspecting a specific goal’s progress, checking why it stopped, or reading its revision before calling goal.set, goal.resume, or goal.markDone.\nDon\'t use when: Browsing multiple goals — use goal.list instead; executing checks right now — use goal.check instead.\nArguments: goalId (optional goal ID from goal.list) or subject (optional { kind: "task", taskId } or { kind: "chat", conversationId }).\nReturns: GoalView { id, subject, objective, state, stopReason?, attemptsUsed, maxAttempts, deadline?, revision, running?, checks: [{ index, kind, label, lastResult? }], attempts }.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid arguments or when no matching goal is found (GoalRefusal), or UNAVAILABLE if disabled.\nKeywords: check goal status, inspect goal, goal progress. Examples: "Why did my goal stop?"; "Check the status and remaining tries of this goal".',
    apply: (input) => guarded(() => engine.find(input)) }));
  registry.register(command({ id: 'goal.list', output: jsonOutput, input: goalListInput, risk: 'read',
    description: 'List goals ordered newest first, optionally filtered by state or subject kind.\nUse when: Finding existing goals, getting a goalId, or reviewing active, blocked, exhausted, met, or cancelled goals.\nDon\'t use when: Inspecting one known goal by ID or subject — use goal.get instead; listing regular tasks — use task.list instead.\nArguments: state (optional goal state filter), subjectKind (optional: "task" or "chat"), limit (optional maximum number of goals to return).\nReturns: Object { goals: GoalView[] } where each item includes id, subject, objective, state, attemptsUsed, maxAttempts, revision, checks, and attempts.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid filter fields, or UNAVAILABLE if disabled.\nKeywords: list goals, active goals, blocked goals. Examples: "Show all my active goals"; "List goals that are blocked or out of tries".', apply: (input) => ({ goals: engine.list(input) }) }));
}

function registerWrites({ registry, engine }: GoalCommandPorts) {
  registry.register(command({ id: 'goal.set', output: jsonOutput, input: goalSetCommandInput, risk: 'local-reversible',
    description: 'Create or replace a done-or-not goal on a task or chat with typed checks and a try budget.\nUse when: The user wants the app to keep trying on a task or chat until specific verifiable checks pass ("keep trying until..."). Call goal.checkKinds first to pick valid checks.\nDon\'t use when: Creating a plain one-off to-do without retry checks — use task.create instead; resuming a blocked or exhausted goal — use goal.resume instead.\nArguments: subject (required: { kind: "task", taskId } or { kind: "chat", conversationId? }; omits conversationId to use the active chat), objective (required goal statement), checks (required 1 to 5 typed checks from goal.checkKinds), maxAttempts (optional try limit including current try; default 3), deadline (optional deadline), expectedRevision (required from goal.get when replacing a live goal).\nReturns: Created GoalView { id, subject, objective, state, attemptsUsed, maxAttempts, revision, checks, attempts }.\nSide effects: Inserts the new goal in SQLite, cancels any replaced live goal on the same subject, and notifies listeners.\nFails when: Throws CommandRefusal with code INPUT if conversationId is missing, subject does not exist, a check fails validation, a live goal exists without matching expectedRevision, or input is invalid; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: set goal, keep trying until, auto retry objective. Examples: "Keep trying this task until all steps are done"; "Set a goal on this chat with up to 4 tries".',
    apply: ({ subject, expectedRevision, ...rest }, caller) => guarded(() => engine.set({ ...rest, subject: subjectFor(subject, caller) },
      { caller: caller.actor, scope: caller.scope, expectedRevision })) }));
  registry.register(command({ id: 'goal.check', output: jsonOutput, input: goalIdInput, risk: 'local-reversible',
    description: 'Evaluate a goal’s checks immediately and record fresh check evidence without spending a try.\nUse when: Re-checking whether a goal’s conditions are now satisfied without triggering another automated attempt.\nDon\'t use when: Reading previously stored results without re-running checks — use goal.get instead; restarting a blocked or exhausted goal — use goal.resume instead.\nArguments: goalId (required goal ID from goal.list or goal.get).\nReturns: Updated GoalView with refreshed check lastResult entries and updated state (marked met if every check passes).\nSide effects: Runs the goal’s read checks, persists check evidence, and marks the goal met if all checks pass. Spends no tries and never starts a new try.\nFails when: Throws CommandRefusal with code INPUT if goalId is invalid or does not exist (GoalRefusal), BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: run goal checks, verify goal now, recheck goal. Examples: "Check if my goal is met now"; "Re-run the checks on this goal without using another try".',
    apply: ({ goalId }) => guarded(() => engine.check(goalId)) }));
  registry.register(command({ id: 'goal.resume', output: jsonOutput, input: goalResumeInput, risk: 'local-reversible',
    approvalBinding: revisionBinding('1', 'goal.resume', goalResumeInput, ({ goalId }) => String(engine.view(goalId).revision)),
    // Extra tries can launch another engine run. Require consent on every agent transport.
    agentNeedsPerson: ({ goalId, addAttempts }) => {
      if (addAttempts > 0) return true;
      // An interrupted run can repeat work even without extra tries.
      const goal = engine.view(goalId);
      return goal.stopReason === 'blocked:uncertain-write' && goal.attempts.at(-1)?.outcome === 'interrupted';
    },
    // Preparation precedes the approval card. A refused budget change must never ask for consent.
    riskFor: ({ goalId, addAttempts, expectedRevision }) => {
      if (!addAttempts) return 'local-reversible';
      try { engine.checkResume(goalId, expectedRevision); } catch (error) {
        if (error instanceof GoalRefusal) throw new CommandRefusal('INPUT', error.message);
        throw error;
      }
      return 'external';
    },
    approval: ({ addAttempts }) => addAttempts
      ? { title: 'Give this goal more tries', detail: 'Each extra try runs the task again with its engine, which can act outside the app.', confirmLabel: 'Add tries' }
      : { title: 'Resume the interrupted goal?', detail: 'The previous run may have completed some work before it stopped.', confirmLabel: 'Resume goal' },
    description: 'Resume a blocked or exhausted goal, optionally adding up to 5 extra tries.\nUse when: Continuing a goal that stopped as blocked or out of tries after resolving the blocker or deciding to increase maxAttempts.\nDon\'t use when: Starting a new goal after one is met or cancelled — use goal.set instead; checking progress without resuming — use goal.check instead.\nArguments: goalId (required goal ID from goal.get/goal.list), addAttempts (required integer 0 to 5 added to maxAttempts, capped at 10; values > 0 require owner approval), expectedRevision (required current revision from goal.get).\nReturns: Updated GoalView after moving the goal back to active and evaluating checks.\nSide effects: Moves the goal to active, raises maxAttempts when addAttempts > 0, evaluates checks, and may launch another attempt. An assistant needs owner approval to resume an interrupted goal or add extra tries.\nFails when: Throws CommandRefusal with code INPUT if goal is missing, finished (met/cancelled), still running, or revision mismatches; CHANGED if revision changed during approval; CommandApprovalError if declined/cancelled; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: resume goal, add more tries, continue blocked goal. Examples: "Give this goal 2 more tries and resume it"; "Continue the blocked goal now that I fixed it".',
    apply: ({ goalId, ...rest }) => guarded(() => engine.resume(goalId, rest)) }));
  registry.register(command({ id: 'goal.cancel', output: jsonOutput, input: goalIdInput, risk: 'local-reversible',
    description: 'Cancel a live goal so no further automated tries will start.\nUse when: Stopping a goal from retrying further.\nDon\'t use when: Resuming a stopped goal — use goal.resume instead; deleting a task — use task.delete instead.\nArguments: goalId (required goal ID from goal.get or goal.list).\nReturns: Updated GoalView showing state "cancelled" if it was live.\nSide effects: Marks the live goal cancelled in SQLite and notifies listeners. An attempt that is already running continues to completion; no new try starts.\nFails when: Throws CommandRefusal with code INPUT if goalId is invalid or does not exist (GoalRefusal), BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: cancel goal, stop retrying, end goal. Examples: "Cancel this goal so it stops retrying"; "Stop the active goal on this chat".', apply: ({ goalId }) => guarded(() => engine.cancel(goalId)) }));
  registry.register(command({ id: 'goal.markDone', output: jsonOutput, input: goalMarkDoneInput, risk: 'local-reversible', agentNeedsPerson: true,
    approvalBinding: revisionBinding('1', 'goal.markDone', goalMarkDoneInput, ({ goalId }) => JSON.stringify(engine.view(goalId))),
    approvalCopy: { title: 'Mark this goal check done', summary: 'You confirm this check is satisfied. The goal is met once every check passes.', actionVerb: 'Mark done' },
    description: 'Confirm a user-confirms check on a goal once the person approves the confirmation card.\nUse when: Completing a manual user-confirms check on a goal so the goal can be re-evaluated and marked met.\nDon\'t use when: Evaluating automated checks — use goal.check instead; completing a regular task step — use task.setStep instead.\nArguments: goalId (required goal ID from goal.get), checkIndex (required 0-based index of a user-confirms check from goal.get).\nReturns: Updated GoalView after recording confirmation and re-evaluating the goal.\nSide effects: Records the user-confirms check as passed and re-evaluates the goal (marking it met if all checks pass). Always requires person approval when called by the agent (agentNeedsPerson).\nFails when: Throws CommandRefusal with code INPUT if goal does not exist or checkIndex is not a user-confirms check, CHANGED if goal state changed during approval, CommandApprovalError if declined/cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: confirm goal check, mark goal done, approve manual check. Examples: "Mark the manual confirmation check on my goal as done"; "Confirm that I completed my part of the goal".',
    apply: ({ goalId, checkIndex }) => guarded(() => engine.markDone(goalId, checkIndex)) }));
  registry.register(command({ id: 'goal.claimContinuation', output: jsonOutput, input: goalClaimInput, risk: 'local-reversible', uiOnly: true,
    description: 'Claim the next scheduled continuation try for a chat goal in the active renderer window.\nUse when: Called by the desktop chat renderer to claim a pending goal continuation attempt and obtain the follow-up message to send.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use goal.get or goal.resume instead.\nArguments: goalId (required goal ID), attemptNo (required positive integer attempt number).\nReturns: Continuation claim payload for the renderer window.\nSide effects: Claims the specified goal attempt in the engine so only one window sends the continuation.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT if goalId/attemptNo is invalid or cannot be claimed (GoalRefusal), BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: claim goal continuation, renderer goal retry, chat goal follow-up. Examples: "Claim the next chat goal attempt in the window"; "Receive the follow-up message for a goal try".',
    apply: ({ goalId, attemptNo }, caller) => guarded(() => engine.claimContinuation(goalId, attemptNo, caller.scope)) }));
}

export function registerGoalCommands(ports: GoalCommandPorts) {
  registerReads(ports);
  registerWrites(ports);
}
