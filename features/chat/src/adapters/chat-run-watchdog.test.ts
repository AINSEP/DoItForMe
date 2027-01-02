import assert from 'node:assert/strict';
import test from 'node:test';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import { watchChatRun } from './chat-run-watchdog.ts';

const wait = (id: string, pending: boolean) => ({ kind: 'approval-wait', payload: { id, pending } }) as RunProtocolEvent;

test('an unanswered card keeps a quiet run alive, and the run is stopped once it is silent with no card', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const outcomes: string[] = [];
  const warnings: boolean[] = [];
  const watchdog = watchChatRun({ signal: new AbortController().signal, interactive: true,
    idleWarning: (waiting) => warnings.push(waiting), settle: ({ message }) => outcomes.push(message ?? '') });
  try {
    watchdog.observe(wait('key-card', true));
    t.mock.timers.tick(300_000);
    assert.deepEqual(outcomes, []);
    assert.deepEqual(warnings, []);

    watchdog.observe(wait('key-card', false));
    t.mock.timers.tick(29_999);
    assert.deepEqual(warnings, []);
    t.mock.timers.tick(1);
    assert.deepEqual(warnings, [true]);
    t.mock.timers.tick(89_999);
    assert.deepEqual(outcomes, []);
    t.mock.timers.tick(1);
    assert.deepEqual(outcomes, ['The assistant stopped responding. You can retry your message.']);
  } finally { watchdog.close(); }
});
