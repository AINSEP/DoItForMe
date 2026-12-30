import assert from 'node:assert/strict';
import { test } from 'node:test';
import { repeat, when } from '../react/schedule/timing-text.ts';

const t = (key: string, values: Record<string, unknown> = {}) =>
  key.replace(/\{(\w+)\}/g, (_match, name: string) => String(values[name]));
const now = Date.UTC(2026, 0, 1, 12);
const cron = (expression: string, enabled = true) =>
  ({ timing: { kind: 'cron' as const, expression }, timezone: 'Asia/Tokyo', enabled, now });

test('a cron schedule reads as its next run in its own time zone, never as the expression', () => {
  // 08:00 in Tokyo on 2 January is 23:00 UTC on 1 January.
  const next = when('en-US', { at: Date.UTC(2026, 0, 1, 23), timezone: 'Asia/Tokyo' });
  assert.equal(repeat('en-US', t, cron('0 8 * * *')), `Next: ${next}`);
  assert.equal(repeat('en-US', t, cron('0 8 * * *'), true), 'Custom schedule');
});

test('paused, never-firing and invalid cron schedules say so', () => {
  assert.equal(repeat('en-US', t, cron('0 8 * * *', false)), 'Custom schedule · Paused');
  assert.equal(repeat('en-US', t, cron('0 0 30 2 *')), 'Invalid schedule');
  assert.equal(repeat('en-US', t, cron('not a cron')), 'Invalid schedule');
  assert.equal(repeat('en-US', t, cron('not a cron'), true), 'Invalid schedule');
});
