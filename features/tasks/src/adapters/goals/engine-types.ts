import type { GoalStopReason, GoalSubject } from '@difm/contracts';
import type { GoalChecks } from './checks.ts';
import type { GoalRow, GoalStore } from './store.ts';

export type PendingKind = 'approval' | 'uncertain-write';
export type EnginePorts = {
  store: GoalStore;
  checks: GoalChecks;
  launch: { task: (input: { goal: GoalRow; attemptNo: number; prompt: string }) => Promise<{ taskAttemptId?: string } | void> };
  pendingApproval: (subject: GoalSubject) => PendingKind | null;
  subjectExists: (subject: GoalSubject) => boolean;
  interruptedTaskAttempt?: (taskId: string) => string | undefined;
  taskWaiting?: (taskId: string) => boolean;
  runningTaskAttempt?: (taskId: string) => string | undefined;
  notify?: (input: { goal: GoalRow; reason: GoalStopReason }) => void;
  now: () => number;
  newId: () => string;
  changed: () => void;
  timeoutMs?: number;
  windowWaitMs?: number;
};
export class GoalRefusal extends Error {}
