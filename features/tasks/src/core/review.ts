import type { Approval, ReviewDecision, RunnerPorts, TaskSnapshot, DraftEdit } from './types.js';

const approvalTtlMs = 24 * 60 * 60_000;
type ReviewTarget = { task: TaskSnapshot; key: string; hold: boolean };

export function bindReviews({ store, workspace, now, newId, digest }: RunnerPorts) {
  const hash = ({ task, key, hold }: ReviewTarget) => digest({
    text: JSON.stringify(['continue-task', task.id, key, hold, task.revision, task.drafts]),
  });
  const valid = ({ task, approval }: { task: TaskSnapshot; approval: Approval }) =>
    approval.expiresAt > now() && approval.hash === hash({ task, ...approval });
  const propose = ({ task, key, hold }: ReviewTarget) => {
    const approval = {
      approvalId: newId(), action: 'continue-task', key, hold,
      state: 'pending', expiresAt: now() + approvalTtlMs, hash: hash({ task, key, hold }),
    } as const;
    store.propose({ id: task.id, approval });
    return approval;
  };
  return { valid, propose, decide: bindDecision({ store, workspace, valid, propose }) };
}

function validateEdits({ task, edits }: { task: TaskSnapshot; edits: readonly DraftEdit[] }) {
  const pending = new Set(task.drafts.filter(({ state }) => state === 'draft').map(({ id }) => id));
  const distinct = new Set(edits.map(({ id }) => id));
  if (!edits.length || distinct.size !== edits.length || edits.some(({ id }) => !pending.has(id))) {
    throw new Error('Choose an available draft to edit.');
  }
}

function bindDecision({ store, workspace, valid, propose }: Pick<RunnerPorts, 'store' | 'workspace'> & {
  valid: (input: { task: TaskSnapshot; approval: Approval }) => boolean;
  propose: (input: ReviewTarget) => Approval;
}) {
  return ({ task, approval, decision, edits }: { task: TaskSnapshot; approval: Approval; decision: ReviewDecision; edits: readonly DraftEdit[] }) => {
    if (decision === 'reject') {
      store.decide({ approvalId: approval.approvalId, state: 'rejected' });
      return;
    }
    if (approval.state !== 'pending' || !valid({ task, approval })) throw new Error('The review expired or the task changed. Refresh the review.');
    if (decision === 'edit') {
      validateEdits({ task, edits });
      workspace.edit({ id: task.id, edits });
      store.decide({ approvalId: approval.approvalId, state: 'superseded' });
      approval = propose({ ...approval, task: workspace.read({ id: task.id }) });
    }
    store.decide({ approvalId: approval.approvalId, state: 'approved' });
  };
}
