import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { goalsDdl } from './testing/goals-ddl.ts';
import { createGoalStore } from './store.ts';

const subject = { kind: 'chat' as const, conversationId: 'c1' };
const base = { scope: 's', subject, objective: 'o', checks: [{ kind: 'user-confirms' as const, label: 'ok' }], maxAttempts: 3, createdBy: 'agent' as const };

function open() {
  const db = new DatabaseSync(':memory:');
  db.exec(goalsDdl);
  return createGoalStore({ db, now: () => 5 });
}

test('a subject has at most one live goal, and a finished one frees the slot', () => {
  const store = open();
  store.insert({ id: 'g1', ...base });
  assert.throws(() => store.insert({ id: 'g2', ...base }));
  assert.ok(store.update(store.get('g1')!, { state: 'cancelled', stopReason: 'cancelled' }));
  store.insert({ id: 'g2', ...base });
  assert.equal(store.live(subject)?.id, 'g2');
});

test('update is compare-and-set on revision and attempts are unique', () => {
  const store = open();
  store.insert({ id: 'g1', ...base });
  const stale = store.get('g1')!;
  assert.ok(store.update(stale, { state: 'checking' }));
  assert.equal(store.update(stale, { state: 'met', stopReason: 'met' }), false);
  store.reserve('g1', 2);
  assert.throws(() => store.reserve('g1', 2));
  assert.equal(store.claim('g1', 2, 'a'), true);
  assert.equal(store.claim('g1', 2, 'b'), false);
});

test('check summaries and evidence are clipped', () => {
  const store = open();
  store.insert({ id: 'g1', ...base });
  store.putCheck({ goalId: 'g1', attemptNo: 1, index: 0, passed: null, summary: 'x'.repeat(500), evidence: 'y'.repeat(9000), at: 1 });
  const [row] = store.checks('g1');
  assert.equal(row!.summary.length, 200);
  assert.equal(row!.evidence.length, 4096);
  assert.equal(row!.passed, null);
});
