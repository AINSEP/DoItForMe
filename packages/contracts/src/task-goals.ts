import { z } from 'zod';

const id = z.uuid();
export const goalSubject = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('task'), taskId: id }),
  z.strictObject({ kind: z.literal('chat'), conversationId: z.string().min(1).max(100) }),
]);
export type GoalSubject = z.output<typeof goalSubject>;

export const goalExpect = z.strictObject({
  path: z.string().min(1).max(200),
  op: z.enum(['truthy', 'falsy', 'equals', 'gte']),
  value: z.union([z.string().max(200), z.number(), z.boolean()]).optional(),
});

export const goalCheck = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('task.done'), taskId: id }),
  z.strictObject({ kind: z.literal('task.steps_done'), taskId: id }),
  z.strictObject({ kind: z.literal('task.draft_approved'), taskId: id }),
  z.strictObject({ kind: z.literal('command'), commandId: z.string().min(1).max(100), input: z.record(z.string(), z.unknown()).default({}),
    expect: goalExpect, label: z.string().min(1).max(120) }),
  z.strictObject({ kind: z.literal('user-confirms'), label: z.string().min(1).max(120) }),
]);
export type GoalCheck = z.output<typeof goalCheck>;

export const goalSpec = z.strictObject({
  subject: goalSubject,
  objective: z.string().min(1).max(500),
  checks: z.array(goalCheck).min(1).max(5),
  maxAttempts: z.number().int().min(1).max(10).default(3),
  deadline: z.number().int().positive().optional(),
});
export type GoalSpec = z.output<typeof goalSpec>;

export const goalStates = ['active', 'checking', 'continuing', 'met', 'exhausted', 'blocked', 'cancelled'] as const;
export const goalState = z.enum(goalStates);
export type GoalState = z.output<typeof goalState>;

export const goalStopReasons = ['met', 'exhausted', 'deadline', 'cancelled', 'blocked:approval', 'blocked:check-unavailable',
  'blocked:uncertain-write', 'blocked:no-window', 'blocked:plugin-disabled', 'blocked:needs-person'] as const;
export const goalStopReason = z.enum(goalStopReasons);
export type GoalStopReason = z.output<typeof goalStopReason>;

export const goalSetInput = goalSpec.extend({ expectedRevision: z.number().int().min(0).optional() });
export const goalGetInput = z.strictObject({ goalId: id.optional(), subject: goalSubject.optional() })
  .refine((value) => Boolean(value.goalId) !== Boolean(value.subject), 'Give either goalId or subject.');
export const goalListInput = z.strictObject({ state: goalState.optional(), subjectKind: z.enum(['task', 'chat']).optional(), limit: z.number().int().min(1).max(50).default(20) });
export const goalIdInput = z.strictObject({ goalId: id });
export const goalResumeInput = z.strictObject({ goalId: id, addAttempts: z.number().int().min(0).max(5).default(0), expectedRevision: z.number().int().min(0) });
export const goalMarkDoneInput = z.strictObject({ goalId: id, checkIndex: z.number().int().min(0).max(4) });
export const goalClaimInput = z.strictObject({ goalId: id, attemptNo: z.number().int().min(1).max(10) });

export type GoalCheckResult = { passed: boolean | null; summary: string; attemptNo: number; at: number };
export type GoalView = {
  id: string; subject: GoalSubject; objective: string; state: GoalState; stopReason?: GoalStopReason;
  attemptsUsed: number; maxAttempts: number; deadline?: number; revision: number;
  checks: { index: number; kind: GoalCheck['kind']; label: string; lastResult?: GoalCheckResult }[];
  attempts: { attemptNo: number; kind: 'initial' | 'continuation'; startedAt?: number; finishedAt?: number; outcome?: string }[];
};

// Commands let a chat goal omit its conversation: the caller's own chat is used.
const goalSubjectInput = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('task'), taskId: id }),
  z.strictObject({ kind: z.literal('chat'), conversationId: z.string().min(1).max(100).optional() }),
]);
export const goalSetCommandInput = goalSetInput.extend({ subject: goalSubjectInput });
export const goalCheckKindsInput = z.strictObject({ search: z.string().max(60).optional() });
export const goalChangedChannel = 'difm:goals:changed';
