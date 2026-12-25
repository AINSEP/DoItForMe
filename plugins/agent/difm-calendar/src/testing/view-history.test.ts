import assert from 'node:assert/strict';
import { it } from 'node:test';
import { noViewHistory, recordView, stepBack, type ShownView, type ViewHistory } from '../react/view-history.ts';

const month: ShownView = { view: 'month', date: '2026-12-24' };
const week: ShownView = { view: 'week', date: '2026-12-24' };
const list: ShownView = { view: 'list', date: '2026-12-24' };
const show = (...views: ShownView[]) => views.reduce<ViewHistory>(recordView, noViewHistory);

it('goes back through earlier views, one step per press', () => {
  let history = show(month, week, list);
  history = stepBack(history);
  assert.deepEqual(history.current, week);
  history = stepBack(history);
  assert.deepEqual(history.current, month);
  assert.equal(stepBack(history), history, 'nothing further back');
});

it('returns to the date the view was showing, and counts no step for moving through dates', () => {
  const later = { view: 'week', date: '2027-01-07' } as const;
  const history = show(week, { view: 'week', date: '2026-12-31' }, later, list);
  assert.deepEqual(history.past, [later]);
});

it('does not count the view it has just gone back to as a new step', () => {
  const history = recordView(stepBack(show(week, list)), week);
  assert.deepEqual(history, { current: week, past: [] });
});

it('keeps a limited number of steps', () => {
  const history = show(...Array.from({ length: 120 }, (_, index) => (index % 2 ? week : list)));
  assert.equal(history.past.length, 50);
});
