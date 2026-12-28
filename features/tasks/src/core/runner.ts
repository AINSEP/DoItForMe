import { taskInterruptionCopy } from './task-runner-i18n.ts';
import { taskRunWaitMessage } from './readiness.js';
import { bindReviews } from './review.js';
import { bindAdvance, bindCompletion, bindSteps, nextStep } from './steps.js';
import type { Approval, Attempt, Claim, DraftEdit, ReviewDecision, RunnerPorts, StepFence, TaskId, TaskSnapshot } from './types.js';

function requireApproval({ approval, approvalId }: { approval: Approval | undefined; approvalId: string }) {
  if (approval?.approvalId !== approvalId) throw new Error('This review has changed. Open the current request.');
  return approval;
}

function publicReview({ approval }: { approval: Approval }) {
  const { hash: _hash, ...review } = approval;
  return review;
}

function runView({ store }: Pick<RunnerPorts, 'store'>) {
  return ({ id }: TaskId) => {
    const attempt = store.latest({ id }) ?? null;
    const approval = store.approval({ id });
    return { attempt, review: approval ? publicReview({ approval }) : null, receipts: store.receipts({ id }) };
  };
}

function requireRunnable({ workspace, id }: Pick<RunnerPorts, 'workspace'> & TaskId) {
  const task = workspace.read({ id });
  if (!task.runnable) throw new Error('This task or its playbook is unavailable for a run.');
  return task;
}

type Bindings = ReturnType<typeof bindRunner>;

function bindRunner(ports: RunnerPorts) {
  const { store, workspace, changed } = ports;
  const steps = bindSteps(ports);
  const reviews = bindReviews(ports);
  const advance = bindAdvance({ ...ports, steps, reviews });
  const complete = bindCompletion({ ...ports, steps, reviews, advance });
  const write = <T,>({ work }: { work: () => T }) => {
    const result = store.transaction({ work });
    changed();
    return result;
  };
  const current = (input: Claim) => {
    const attempt = store.latest(input);
    return attempt?.attemptId === input.attemptId && attempt.state === 'running' ? attempt : undefined;
  };
  const active = (input: Claim) => {
    const attempt = current(input);
    if (!attempt) throw new Error('This task attempt is no longer active.');
    const task = requireRunnable({ workspace, id: input.id });
    if (task.revision !== attempt.revision) throw new Error('The task or playbook changed. Start a fresh attempt.');
    return { attempt, task };
  };
  return { steps, reviews, advance, complete, write, current, active };
}

function matchesReview({ store, approval, task }: Pick<RunnerPorts, 'store'> & { approval: Approval; task: TaskSnapshot }) {
  const step = nextStep({ steps: store.steps({ id: task.id }), task });
  return step?.key === approval.key && !step.handoff && Boolean(step.review) !== approval.hold;
}

function requireStartable({ workspace, id, actor }: Pick<RunnerPorts, 'workspace'> & TaskId & { actor: 'user' | 'agent' }) {
  const task = requireRunnable({ workspace, id });
  const waiting = taskRunWaitMessage(task, actor);
  if (waiting) throw new Error(waiting);
  return task;
}

function bindStart(ports: RunnerPorts & Bindings) {
  const { write, store, workspace, steps, reviews, advance, now, newId } = ports;
  return ({ id, engine, actor = 'agent' }: TaskId & { engine: string; actor?: 'user' | 'agent' }) => write({ work: () => {
    const previous = store.latest({ id });
    if (previous?.state === 'running') throw new Error('This task is already running.');
    const task = requireStartable({ workspace, id, actor });
    const approval = store.approval({ id });
    if (approval) {
      if (approval.state !== 'approved' || !reviews.valid({ task, approval }) || !matchesReview({ store, approval, task })) {
        throw new Error('Review this task before continuing.');
      }
      store.decide({ approvalId: approval.approvalId, state: 'consumed' });
      workspace.approve({ id, draftIds: task.drafts.filter(({ state }) => state === 'draft').map((draft) => draft.id) });
      if (!approval.hold) steps.write({ id, key: approval.key, state: 'done' });
      workspace.evidence({ id, actor: 'user', message: 'Approved review used to continue the task.' });
    }
    for (const step of store.steps({ id }).filter(({ state }) => state === 'doing')) {
      steps.write({ id, key: step.key, state: 'failed', notes: 'Previous step attempt replaced.' });
    }
    const attempt: Attempt = { id, attemptId: newId(), engine, runId: null, revision: task.revision, state: 'running', at: now() };
    store.open(attempt);
    workspace.status({ id, state: 'running', reason: null });
    return advance({ attempt, task: workspace.read({ id }) });
  } });
}

function bindReviewActions({ write, store, workspace, reviews, steps }: RunnerPorts & Bindings) {
  return {
    decide: ({ id, approvalId, decision, edits = [], requireCurrent = false }: TaskId & {
      approvalId: string; decision: ReviewDecision; edits?: readonly DraftEdit[]; requireCurrent?: boolean;
    }) =>
      write({ work: () => {
        const task = decision === 'reject' && !requireCurrent ? workspace.read({ id }) : requireRunnable({ workspace, id });
        const attempt = store.latest({ id });
        if (attempt?.state !== 'waiting') throw new Error('This task is no longer waiting for review.');
        const approval = requireApproval({ approval: store.approval({ id }), approvalId });
        if (requireCurrent && (approval.state !== 'pending' || !reviews.valid({ task, approval }) || !matchesReview({ store, approval, task }))) {
          throw new Error('This task review is no longer current. Call taskRun.refresh with the task ID and current approval ID before retrying.');
        }
        reviews.decide({ task, approval, decision, edits });
        if (decision === 'reject') steps.settle({ attempt, state: 'rejected' });
        const messages = { reject: 'Review rejected.', approve: 'Review approved.', edit: 'Drafts edited and review approved.' };
        workspace.evidence({ id, actor: 'user', message: messages[decision] });
      } }),
    refresh: ({ id, approvalId }: TaskId & { approvalId: string }) => write({ work: () => {
      const task = requireRunnable({ workspace, id });
      const approval = requireApproval({ approval: store.approval({ id }), approvalId });
      store.decide({ approvalId, state: 'superseded' });
      if (matchesReview({ store, approval, task })) {
        reviews.propose({ ...approval, task });
      } else {
        const attempt = store.latest({ id });
        if (attempt?.state === 'waiting') steps.settle({ attempt, state: 'rejected' });
        workspace.evidence({ id, actor: 'agent', message: 'The playbook changed. Start a fresh attempt.' });
      }
    } }),
  };
}

function bindRunActions({ write, store, workspace, steps, active, current, complete, redact }: RunnerPorts & Bindings) {
  const fenced = (input: StepFence) => {
    const context = active(input);
    const step = steps.doing(input);
    if (step?.key !== input.key || step.attempt !== input.version) throw new Error('This step attempt is no longer active.');
    return context;
  };
  const fail = ({ attempt, state, notes }: { attempt: Attempt; state: 'failed' | 'interrupted'; notes: string }) => {
    const step = steps.doing(attempt);
    if (step) steps.write({ ...attempt, key: step.key, state: 'failed', notes });
    steps.settle({ attempt, state });
    workspace.evidence({ id: attempt.id, actor: 'agent', message: notes });
  };
  return {
    active: (input: Claim) => { active(input); return steps.doing(input) ?? null; },
    link: (input: Claim & { runId: string }) => write({ work: () => {
      if (store.latest(input)?.attemptId === input.attemptId) store.link(input);
    } }),
    complete: (input: Parameters<typeof complete>[0]['input']) =>
      write({ work: () => {
        if (store.hasActions(input)) throw new Error('Wait for the external read to finish before completing this step.');
        return complete({ input, ...fenced(input) });
      } }),
    draft: (input: StepFence & { kind: string; content: string }) => write({ work: () => {
      const { task } = fenced(input);
      if (task.drafts.filter(({ state }) => state === 'draft').length >= 30) throw new Error('Review the saved drafts before adding more.');
      const draft = workspace.save({ ...input, content: redact({ text: input.content }) });
      workspace.evidence({ id: input.id, actor: 'agent', message: `Draft saved: ${draft.kind}.` });
      return draft;
    } }),
    finish: (input: Claim & { interrupted: boolean; notes: string }) => write({ work: () => {
      const attempt = current(input);
      if (attempt) {
        store.unknown({ attemptId: attempt.attemptId });
        fail({ attempt, state: input.interrupted ? 'interrupted' : 'failed', notes: input.notes });
      }
    } }),
    recover: () => write({ work: () => {
      store.unknown({});
      for (const attempt of store.running({})) fail({ attempt, state: 'interrupted', notes: taskInterruptionCopy.recovered });
    } }),
  };
}

function bindActionReceipts({ store, now, newId, digest, write, active }: RunnerPorts & Bindings) {
  return {
    reserveReceipt: (input: Claim & { operation: string; target: string; action?: string }) => write({ work: () => {
      active(input);
      const receiptId = newId();
      store.receipt({ ...input, receipt: {
        receiptId, action: input.action ?? 'Read external tool', target: digest({ text: JSON.stringify([input.operation, input.target]) }),
        at: now(), outcome: 'started',
      } });
      return receiptId;
    } }),
    finishReceipt: (input: Parameters<RunnerPorts['store']['outcome']>[0]) => write({ work: () => store.outcome(input) }),
  };
}

export function createTaskRunner(ports: RunnerPorts) {
  const bindings = { ...ports, ...bindRunner(ports) };
  return { view: runView(ports), start: bindStart(bindings), ...bindReviewActions(bindings),
    ...bindRunActions(bindings), ...bindActionReceipts(bindings) };
}
