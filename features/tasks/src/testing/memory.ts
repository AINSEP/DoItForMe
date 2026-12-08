import type { Approval, Attempt, Receipt, RunnerStore, Step } from '../core/types.ts';

type ApprovalState = Approval['state'] | 'consumed' | 'rejected' | 'superseded';
function memoryTables() {
  return {
    attempts: new Map<string, Attempt>(),
    steps: new Map<string, Map<string, Step>>(),
    approvals: new Map<string, { id: string; approval: Approval; state: ApprovalState }>(),
    receipts: new Map<string, { attemptId: string; receipt: Receipt }>(),
  };
}

/** A detached, transactional double for the attempt, approval and receipt store. */
export function createMemoryRunnerStore(): RunnerStore {
  let tables = memoryTables();
  let writing = false;
  const transaction: RunnerStore['transaction'] = ({ work }) => {
    if (writing) throw new Error('The runner store does not support nested transactions.');
    const before = structuredClone(tables);
    writing = true;
    try { return work(); }
    catch (error) { tables = before; throw error; }
    finally { writing = false; }
  };
  const current = () => tables;
  return { transaction, ...attempts(current), ...approvals(current), ...receipts(current) };
}

type Tables = () => ReturnType<typeof memoryTables>;

function attempts(current: Tables): Pick<RunnerStore, 'latest' | 'running' | 'open' | 'link' | 'settle' | 'steps' | 'putStep'> {
  const matchingAttempt = ({ id, attemptId }: { id: string; attemptId: string }) => {
    const attempt = current().attempts.get(attemptId);
    return attempt?.id === id ? attempt : undefined;
  };
  return {
    latest: ({ id }) => structuredClone([...current().attempts.values()].findLast((attempt) => attempt.id === id)),
    running: () => structuredClone([...current().attempts.values()].filter(({ state }) => state === 'running')),
    open: (attempt) => {
      if (current().attempts.has(attempt.attemptId)) throw new Error('The attempt already exists.');
      if (attempt.state === 'running' && [...current().attempts.values()].some((row) => row.id === attempt.id && row.state === 'running')) {
        throw new Error('The task already has a running attempt.');
      }
      current().attempts.set(attempt.attemptId, { ...attempt });
    },
    link: ({ id, attemptId, runId }) => {
      const attempt = matchingAttempt({ id, attemptId });
      if (attempt?.runId === null) attempt.runId = runId;
    },
    settle: ({ id, attemptId, state }) => {
      const attempt = matchingAttempt({ id, attemptId });
      if (attempt && ['running', 'waiting', 'rejected'].includes(attempt.state)) attempt.state = state;
    },
    steps: ({ id }) => structuredClone([...(current().steps.get(id)?.values() ?? [])]),
    putStep: ({ id, step }) => {
      const steps = current().steps.get(id) ?? new Map<string, Step>();
      steps.set(step.key, { ...step });
      current().steps.set(id, steps);
    },
  };
}

function approvals(current: Tables): Pick<RunnerStore, 'approval' | 'propose' | 'decide'> {
  const activeApproval = (state: ApprovalState) => state === 'approved' || state === 'pending';
  return {
    approval: ({ id }) => {
      for (const row of current().approvals.values()) {
        if (row.id === id && (row.state === 'approved' || row.state === 'pending')) return { ...row.approval, state: row.state };
      }
    },
    propose: ({ id, approval }) => {
      if (current().approvals.has(approval.approvalId) || [...current().approvals.values()].some((row) => row.id === id && activeApproval(row.state))) {
        throw new Error('The approval already exists.');
      }
      current().approvals.set(approval.approvalId, { id, approval: { ...approval }, state: 'pending' });
    },
    decide: ({ approvalId, state }) => {
      const row = current().approvals.get(approvalId);
      if (row && activeApproval(row.state)) row.state = state;
    },
  };
}

function receipts(current: Tables): Pick<RunnerStore, 'hasActions' | 'receipt' | 'outcome' | 'unknown' | 'receipts'> {
  return {
    hasActions: ({ attemptId }) => [...current().receipts.values()].some((row) => row.attemptId === attemptId && row.receipt.outcome === 'started'),
    receipt: ({ attemptId, receipt }) => {
      if (!current().attempts.has(attemptId) || current().receipts.has(receipt.receiptId)) throw new Error('The receipt is not valid for this attempt.');
      current().receipts.set(receipt.receiptId, { attemptId, receipt: { ...receipt } });
    },
    outcome: ({ receiptId, outcome }) => {
      const row = current().receipts.get(receiptId);
      if (row?.receipt.outcome === 'started') row.receipt.outcome = outcome;
    },
    unknown: ({ attemptId }) => {
      for (const row of current().receipts.values()) {
        if ((!attemptId || row.attemptId === attemptId) && row.receipt.outcome === 'started') row.receipt.outcome = 'unknown';
      }
    },
    receipts: ({ id }) => [...current().receipts.values()].reverse()
      .filter(({ attemptId }) => current().attempts.get(attemptId)?.id === id)
      .slice(0, 100).map(({ receipt }) => ({ ...receipt })),
  };
}
