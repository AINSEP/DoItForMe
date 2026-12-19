import assert from 'node:assert/strict';
import { test } from 'node:test';

test('setup refusal never starts a turn or capture', async () => {
  const { runCaseStages } = await import('../run.mjs');
  const state = {};
  const refusal = new Error('Setup refused.');
  await assert.rejects(runCaseStages(state, {
    setup: () => { throw refusal; },
    turn: () => assert.fail('turn started'),
    check: () => assert.fail('checks started'),
    capture: () => assert.fail('capture started'),
  }), refusal);
  assert.equal(state.phase, 'setup');
});

test('a mid-turn Calendar edit runs once and a later capture error preserves a failed check', async () => {
  const { runCaseStages, prepareCaseTurn } = await import('../run.mjs');
  const state = { fixtureExpected: { calendar: [{ id: 'one' }] } };
  const edits = [];
  const edit = { existingTitle: 'Meeting', title: 'Moved' };
  const result = await runCaseStages(state, {
    setup: () => ({ state }),
    turn: async (context) => {
      assert.equal(state.phase, 'turn');
      const handled = await prepareCaseTurn(context, { calendarLocal: edit }, 1, async ({ seed }) => {
        edits.push(seed);
        return { id: 'one', title: seed.title };
      });
      assert.equal(handled, true);
      return {};
    },
    check: () => ({ status: 'fail', reason: 'Wrong page.' }),
    capture: () => { throw new Error('Capture failed.'); },
  });
  assert.equal(state.phase, 'capture');
  assert.deepEqual(edits, [edit]);
  assert.deepEqual(state.fixtureExpected.calendar, [{ id: 'one', title: 'Moved', start: undefined, end: undefined }]);
  assert.equal(result.status, 'fail');
  assert.match(result.reason, /Wrong page/u);
});
