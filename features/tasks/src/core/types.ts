import type { Task, TaskId, Claim, StepFence, Definition, StepState, Step, AttemptState, Attempt, Draft, Review, Approval, ReviewDecision, DraftEdit, ReceiptOutcome, Receipt } from '@difm/contracts';
export { type TaskId, type Claim, type StepFence, type Definition, type StepState, type Step, type AttemptState, type Attempt, type Draft, type Review, type Approval, type ReviewDecision, type DraftEdit, type ReceiptOutcome, type Receipt } from '@difm/contracts';

export interface TaskSnapshot extends Pick<Task, 'waitsFor'> {
  id: string;
  steps: readonly Definition[];
  revision: string;
  runnable: boolean;
  drafts: readonly Draft[];
}

export interface TaskWorkspace {
  read(input: TaskId): TaskSnapshot;
  save(input: TaskId & { kind: string; content: string }): Draft;
  edit(input: TaskId & { edits: readonly DraftEdit[] }): void;
  approve(input: TaskId & { draftIds: readonly string[] }): void;
  status(input: TaskId & { state: AttemptState; reason: string | null }): void;
  evidence(input: TaskId & { actor: 'user' | 'agent'; message: string; evidence?: string }): void;
}

export interface RunnerStore {
  transaction<T>(input: { work: () => T }): T;
  latest(input: TaskId): Attempt | undefined;
  running(input: Record<string, never>): Attempt[];
  open(input: Attempt): void;
  link(input: Claim & { runId: string }): void;
  settle(input: Claim & { state: AttemptState }): void;
  steps(input: TaskId): Step[];
  putStep(input: TaskId & { step: Step }): void;
  approval(input: TaskId): Approval | undefined;
  propose(input: TaskId & { approval: Approval }): void;
  decide(input: { approvalId: string; state: 'approved' | 'consumed' | 'rejected' | 'superseded' }): void;
  hasActions(input: Claim): boolean;
  receipt(input: Claim & { receipt: Receipt }): void;
  outcome(input: { receiptId: string; outcome: Exclude<ReceiptOutcome, 'started'> }): void;
  unknown(input: { attemptId?: string }): void;
  receipts(input: TaskId): Receipt[];
}

export interface RunnerPorts {
  store: RunnerStore;
  workspace: TaskWorkspace;
  now: () => number;
  newId: () => string;
  digest: (input: { text: string }) => string;
  redact: (input: { text: string }) => string;
  changed: () => void;
}
