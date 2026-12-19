import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarProblems, findSeededItem, libraryProblems, preflight, sameInstant } from './preflight.mjs';

test('a dead server or detached page blocks the case', () => {
  const result = preflight({ serverAnswered: false, pageAttached: false });
  assert.equal(result.ok, false);
  assert.deepEqual(result.problems, ['The app server is not answering.', 'The browser page is not attached.']);
  assert.equal(preflight({ serverAnswered: true, pageAttached: true }).ok, true);
});

test('a same-name preexisting Library file cannot satisfy a missing seed', () => {
  const items = [{ id: 'old', name: 'Demo handoff.txt' }];
  assert.equal(findSeededItem({ items, name: 'Demo handoff.txt', id: 'new' }), undefined);
  assert.deepEqual(findSeededItem({ items: [...items, { id: 'new', name: 'Demo handoff.txt' }], name: 'Demo handoff.txt', id: 'new' }),
    { id: 'new', name: 'Demo handoff.txt' });
  // Without a returned ID the older item is not proof that this drop landed.
  assert.equal(findSeededItem({ items, name: 'Demo handoff.txt', before: new Set(['old']) }), undefined);
  assert.deepEqual(findSeededItem({ items, name: 'Demo handoff.txt' }), { id: 'old', name: 'Demo handoff.txt' });
});

test('a missing or renamed Library seed is reported by exact identity', () => {
  assert.deepEqual(libraryProblems({ expected: [{ id: 'a', name: 'One.pdf' }], actual: [{ id: 'b', name: 'One.pdf' }] }),
    ['The seeded Library file One.pdf (a) is missing.']);
  assert.deepEqual(libraryProblems({ expected: [{ id: 'a', name: 'One.pdf' }], actual: [{ id: 'a', name: 'Other.pdf' }] }),
    ['The Library item a is named Other.pdf, not One.pdf.']);
  assert.deepEqual(libraryProblems({ expected: [{ id: 'a', name: 'One.pdf' }], actual: [{ id: 'a', name: 'One.pdf' }] }), []);
});

test('two Calendar seeds with one title must match two distinct live rows', () => {
  const winter = { id: 'w', title: 'Standup', start: '2026-12-09T09:00:00-08:00' };
  const spring = { id: 's', title: 'Standup', start: '2026-03-09T09:00:00-07:00' };
  assert.equal(sameInstant(winter.start, '2026-12-09T17:00:00Z'), true);
  assert.equal(sameInstant(winter.start, spring.start), false);
  assert.deepEqual(calendarProblems({ expected: [winter, spring], actual: [winter, spring] }), []);
  assert.deepEqual(calendarProblems({ expected: [winter, spring], actual: [winter] }),
    ['The seeded Calendar event Standup at 2026-03-09T09:00:00-07:00 is missing from the live Calendar.']);
  // One live row cannot satisfy two expected seeds, even when their titles match.
  assert.deepEqual(calendarProblems({ expected: [{ title: 'Standup', start: winter.start }, { title: 'Standup', start: winter.start }], actual: [winter] }),
    ['The seeded Calendar event Standup at 2026-12-09T09:00:00-08:00 is missing from the live Calendar.']);
});

test('a broad Calendar expectation can be reassigned to leave room for an exact ID', () => {
  const actual = [{ id: 'first', title: 'Meeting' }, { id: 'second', title: 'Meeting' }];
  const expected = [{ title: 'Meeting' }, { id: 'first', title: 'Meeting' }];
  assert.deepEqual(calendarProblems({ expected: [...expected].reverse(), actual }), []);
  assert.deepEqual(calendarProblems({ expected, actual }), []);
});

for (const count of [2, 21]) {
  test(`${count} identical drops cannot share one new Library item`, async () => {
    const { dropFiles } = await import('./drop-files.mjs');
    const item = { id: 'only', name: 'Meeting.txt' };
    let batches = 0;
    const page = { evaluate: async (_evaluate, args) => {
      if (args.files) { batches++; return {}; }
      return { items: batches ? [item] : [] };
    } };
    const drop = Array.from({ length: count }, () => ({ name: item.name, text: 'synthetic' }));
    await assert.rejects(dropFiles({ page, step: { drop } }), { code: 'EVAL_SEED_FILE_MISSING' });
  });
}

test('the saved Calendar receipt requires the stored end to match', async () => {
  const { verifiedCalendarSeed } = await import('./preflight.mjs');
  const saved = { id: 'first', title: 'Meeting', start: '2026-12-19T14:00Z', end: '2026-12-19T16:00Z' };
  assert.deepEqual(verifiedCalendarSeed(saved, [saved]), saved);
  assert.throws(() => verifiedCalendarSeed(saved, [{ ...saved, end: '2026-12-19T15:00Z' }]),
    { code: 'EVAL_SEED_CALENDAR_MISMATCH' });
});
