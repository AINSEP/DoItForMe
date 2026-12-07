import type { Attempt, AttemptState, Definition, RunnerPorts, Step, StepFence, TaskId, TaskSnapshot } from './types.js';
import type { bindReviews } from './review.js';

export function bindSteps({ store, workspace }: RunnerPorts) {
  const doing = (input: TaskId) => store.steps(input).find(({ state }) => state === 'doing');
  const write = ({ id, key, state, notes = null }: TaskId & { key: string; state: Step['state']; notes?: string | null }) => {
    const previous = store.steps({ id }).find((step) => step.key === key);
    const attempt = (previous?.attempt ?? 0) + Number(state === 'doing');
    const step = { key, state, attempt, notes };
    store.putStep({ id, step });
    return step;
  };
  const settle = ({ attempt, state, reason = null }: { attempt: Attempt; state: AttemptState; reason?: string | null }) => {
    store.settle({ ...attempt, state });
    workspace.status({ id: attempt.id, state, reason });
    return { ...attempt, state };
  };
  return { write, doing, settle };
}

type AdvancePorts = RunnerPorts & { reviews: ReturnType<typeof bindReviews>; steps: ReturnType<typeof bindSteps> };

export function nextStep({ steps, task }: { steps: readonly Step[]; task: TaskSnapshot }) {
  const done = new Set(steps.filter(({ state }) => state === 'done').map(({ key }) => key));
  return task.steps.find(({ key }) => !done.has(key));
}

export function bindAdvance({ store, steps, reviews, workspace }: AdvancePorts) {
  return ({ attempt, task }: { attempt: Attempt; task: TaskSnapshot }) => {
    const { id } = attempt;
    const next = nextStep({ steps: store.steps({ id }), task });
    if (!next) return steps.settle({ attempt, state: 'done' });
    if (next.handoff) {
      steps.write({ id, key: next.key, state: 'waiting-on-you' });
      workspace.evidence({ id, actor: 'agent', message: 'Ready for you to finish the final step.' });
      return steps.settle({ attempt, state: 'ready' });
    }
    if (next.review) {
      steps.write({ id, key: next.key, state: 'waiting-on-you' });
      reviews.propose({ task, key: next.key, hold: false });
      return steps.settle({ attempt, state: 'waiting' });
    }
    steps.write({ id, key: next.key, state: 'doing' });
    return attempt;
  };
}

type ResultInput = StepFence & { outcome: 'done' | 'skipped' | 'needs-input'; notes: string; evidence?: string | undefined };

export function bindCompletion({ workspace, steps, advance, reviews, redact }: AdvancePorts & {
  advance: ReturnType<typeof bindAdvance>;
}) {
  return ({ input, attempt, task }: { input: ResultInput; attempt: Attempt; task: TaskSnapshot }) => {
    const { id, key, outcome } = input;
    const definition = task.steps.find((step) => step.key === key);
    if (!definition) throw new Error('The task playbook changed. Start a fresh attempt.');
    const notes = redact({ text: input.notes });
    if (outcome === 'needs-input') {
      steps.write({ id, key, state: 'waiting-on-you', notes });
      reviews.propose({ task, key, hold: true });
      return steps.settle({ attempt, state: 'waiting' });
    }
    if (outcome === 'skipped') {
      steps.write({ id, key, state: 'done', notes });
      workspace.evidence({ id, actor: 'agent', message: 'Task skipped.', evidence: notes });
      return steps.settle({ attempt, state: 'skipped', reason: notes });
    }
    assertEvidence({ task, definition });
    steps.write({ id, key, state: 'done', notes });
    workspace.evidence({ id, actor: 'agent', message: `Step completed: ${definition.label}.`,
      ...(input.evidence ? { evidence: redact({ text: input.evidence }) } : {}) });
    return advance({ attempt, task });
  };
}

function assertEvidence({ task, definition }: { task: TaskSnapshot; definition: Definition }) {
  const kinds = definition.draftKinds;
  if (kinds && !task.drafts.some(({ kind }) => kinds.includes(kind))) {
    throw new Error(`Save a draft for this step: ${kinds.join(', ')}.`);
  }
  if (definition.requiresDraft && !task.drafts.length) throw new Error('Save a draft before completing this step.');
}
