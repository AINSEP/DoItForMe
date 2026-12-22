import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitingAttributes } from './learning-waiting.ts';

const t = (key: string, vars: Record<string, string> = {}) => key.replace(/\{(\w+)\}/gu, (_, name: string) => vars[name] ?? '');

test('only the Learning row with something waiting carries a count', () => {
  assert.deepEqual(waitingAttributes({ id: 'learning', name: 'Learning', waiting: 3, t }),
    { linkAttributes: { 'data-count': '3', 'aria-label': 'Learning, 3 waiting' } });
  assert.deepEqual(waitingAttributes({ id: 'learning', name: 'Learning', waiting: 0, t }), {});
  assert.deepEqual(waitingAttributes({ id: 'memory', name: 'Memory', waiting: 3, t }), {});
});
