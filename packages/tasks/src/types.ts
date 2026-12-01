export type TaskId = { id: string };
export type Claim = TaskId & { attemptId: string };
export type StepFence = Claim & { key: string; version: number };

export type Definition = {
  key: string;
  label: string;
  review?: boolean;
  handoff?: boolean;
  requiresDraft?: boolean;
  draftKinds?: readonly string[] | undefined;
};

export type StepState = 'todo' | 'doing' | 'waiting-on-you' | 'done' | 'failed';
export type Step = { key: string; state: StepState; attempt: number; notes: string | null };
export type AttemptState = 'running' | 'waiting' | 'ready' | 'done' | 'skipped' | 'failed' | 'interrupted' | 'rejected';
export type Attempt = Claim & { engine: string; runId: string | null; revision: string; state: AttemptState; at: number };

export type Draft = { id: string; kind: string; content: string; state: 'draft' | 'approved'; fileRef: string | null };
export type Review = {
  approvalId: string;
  key: string;
  action: 'continue-task';
  expiresAt: number;
  state: 'pending' | 'approved';
  hold: boolean;
};
export type Approval = Review & { hash: string };
export type ReviewDecision = 'approve' | 'reject' | 'edit';
export type DraftEdit = { id: string; content: string };
export type ReceiptOutcome = 'started' | 'succeeded' | 'failed' | 'unknown';
export type Receipt = { receiptId: string; action: string; target: string; outcome: ReceiptOutcome; at: number };

export interface TaskSnapshot {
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
