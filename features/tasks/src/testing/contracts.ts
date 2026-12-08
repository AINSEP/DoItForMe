import assert from 'node:assert/strict';
import type { Attempt, RunnerStore } from '../core/types.ts';

export type RunnerStoreFixture = { store: RunnerStore; id: string; close?: () => void };

/** Run the same fencing, ordering, review and rollback contract against a fresh fixture. */
export function runRunnerStoreContractTests(factory: () => RunnerStoreFixture) {
  const { store, id, close } = factory();
  const first: Attempt = { id, attemptId: 'attempt-1', engine: 'codex', runId: null, revision: 'task-rev', state: 'running', at: 7 };
  const second = { ...first, attemptId: 'attempt-2', at: 7 };
  try {
    store.open(first);
    store.link({ id: 'wrong-task', attemptId: first.attemptId, runId: 'unrelated' });
    store.link({ ...first, runId: 'run-1' });
    store.link({ ...first, runId: 'late-link' });
    assert.equal(store.latest({ id })?.runId, 'run-1');
    assert.throws(() => store.open(first));
    assert.throws(() => store.transaction({ work: () => {
      store.settle({ ...first, state: 'waiting' });
      store.open(second);
      store.putStep({ id, step: { key: 'rollback', state: 'doing', attempt: 1, notes: null } });
      throw new Error('rollback');
    } }), /rollback/u);
    assert.equal(store.latest({ id })?.attemptId, first.attemptId);
    assert.equal(store.latest({ id })?.state, 'running');
    assert.ok(!store.steps({ id }).some(({ key }) => key === 'rollback'));

    store.settle({ ...first, state: 'waiting' });
    store.propose({ id, approval: { approvalId: 'approval-1', key: 'review', action: 'continue-task',
      state: 'pending', hold: true, hash: 'draft-hash', expiresAt: 100 } });
    assert.equal(store.approval({ id })?.hold, true);
    store.decide({ approvalId: 'approval-1', state: 'approved' });
    assert.equal(store.approval({ id })?.state, 'approved');
    store.decide({ approvalId: 'approval-1', state: 'consumed' });
    assert.equal(store.approval({ id }), undefined);

    store.settle({ ...first, state: 'done' });
    store.open(second);
    assert.equal(store.latest({ id })?.attemptId, second.attemptId);
    assert.deepEqual(store.running({}).map(({ attemptId }) => attemptId), [second.attemptId]);
    for (const [attempt, receiptId] of [[first, 'one'], [second, 'two']] as const) {
      store.receipt({ ...attempt, receipt: { receiptId, at: 7, action: 'read', target: 'fixture', outcome: 'started' } });
    }
    store.outcome({ receiptId: 'one', outcome: 'succeeded' });
    store.unknown({ attemptId: second.attemptId });
    store.outcome({ receiptId: 'two', outcome: 'succeeded' });
    assert.deepEqual(store.receipts({ id }).map(({ receiptId, outcome }) => [receiptId, outcome]), [['two', 'unknown'], ['one', 'succeeded']]);
    assert.equal(store.hasActions(second), false);
  } finally { close?.(); }
}
