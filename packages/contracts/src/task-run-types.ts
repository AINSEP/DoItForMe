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
