import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextOccurrence } from '../dist/index.js';

function next({ expression, after, timezone = 'UTC' }) {
  return new Date(nextOccurrence({ timing: { kind: 'cron', expression }, timezone, after: Date.parse(after) })).toISOString();
}

function verify({ expression, after, expected, timezone }) {
  assert.equal(next({ expression, after, timezone }), new Date(expected).toISOString());
}

test('five cron fields, lists, ranges, steps, names and day matching', () => {
  verify({ expression: '5,20,35 7-11/2 6 JAN,MAR *', after: '2026-01-06T07:05Z', expected: '2026-01-06T07:20Z' });
  verify({ expression: '5,20,35 7-11/2 6 JAN,MAR *', after: '2026-01-06T07:35Z', expected: '2026-01-06T09:05Z' });
  verify({ expression: '5,20,35 7-11/2 6 JAN,MAR *', after: '2026-01-06T12:00Z', expected: '2026-03-06T07:05Z' });
  verify({ expression: '*/15 8 * * MON-FRI', after: '2026-01-09T08:45Z', expected: '2026-01-12T08:00Z' });
  verify({ expression: '0 8 1 * MON', after: '2026-01-02T00:00Z', expected: '2026-01-05T08:00Z' });
  verify({ expression: '0 8 * * 7', after: '2026-01-02T00:00Z', expected: '2026-01-04T08:00Z' });
});

test('invalid cron fields, impossible dates and invalid timezones are rejected clearly', () => {
  for (const expression of ['0 0 * *', '0 0 * * * *', '60 0 * * *', '0 24 * * *', '0 0 0 * *',
    '0 0 * 13 *', '0 0 * * 8', '*/0 0 * * *', '10-2 0 * * *', 'nope 0 * * *']) {
    assert.throws(() => next({ expression, after: '2026-01-01T00:00Z' }), /cron/i, expression);
  }
  assert.throws(() => next({ expression: '0 0 30 2 *', after: '2026-01-01T00:00Z' }), /no future/i);
  assert.throws(() => next({ expression: '* * * * *', timezone: 'Mars/Base', after: '2026-01-01T00:00Z' }), /timezone/i);
});

test('Los Angeles fixed-time spring gaps shift and fall folds fire once', () => {
  const timezone = 'America/Los_Angeles';
  verify({ expression: '30 2 * * *', timezone, after: '2026-03-08T09:00Z', expected: '2026-03-08T10:00Z' });
  verify({ expression: '30 1 * * *', timezone, after: '2026-11-01T07:00Z', expected: '2026-11-01T08:30Z' });
  verify({ expression: '30 1 * * *', timezone, after: '2026-11-01T08:30Z', expected: '2026-11-02T09:30Z' });
  verify({ expression: '*/30 1 * * *', timezone, after: '2026-11-01T08:30Z', expected: '2026-11-01T09:00Z' });
});

test('London fixed-time spring gaps shift and fall folds fire once', () => {
  const timezone = 'Europe/London';
  verify({ expression: '30 1 * * *', timezone, after: '2026-03-29T00:00Z', expected: '2026-03-29T01:00Z' });
  verify({ expression: '30 1 * * *', timezone, after: '2026-10-25T00:00Z', expected: '2026-10-25T00:30Z' });
  verify({ expression: '30 1 * * *', timezone, after: '2026-10-25T00:30Z', expected: '2026-10-26T01:30Z' });
  verify({ expression: '*/30 1 * * *', timezone, after: '2026-10-25T00:30Z', expected: '2026-10-25T01:00Z' });
});

test('leap days and the last day of short and long months', () => {
  verify({ expression: '0 12 29 FEB *', after: '2024-02-29T12:00Z', expected: '2028-02-29T12:00Z' });
  verify({ expression: '0 12 L * *', after: '2028-01-31T12:00Z', expected: '2028-02-29T12:00Z' });
  verify({ expression: '0 12 L * *', after: '2028-02-29T12:00Z', expected: '2028-03-31T12:00Z' });
  verify({ expression: '0 12 31 * *', after: '2026-04-01T00:00Z', expected: '2026-05-31T12:00Z' });
});
