import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createChatRunProjection } from '../adapters/chat-run-projection.ts';
import { engineFailure } from '../adapters/engine-failure.ts';
import { bindNoticeLanguage, limitNotice } from '../core/limit-notice.js';
import { failureCopy } from '../core/run-failure-i18n.js';

after(() => bindNoticeLanguage(() => 'en'));

const hour = 60 * 60 * 1000;
const noon = new Date(2026, 2, 5, 12, 0).getTime();
const clock = { hour: 'numeric', minute: '2-digit' } as const;

function reply(errors: { resetsAtMs?: number; message?: string }[], end = false) {
  const projection = createChatRunProjection({ agentId: 'claude' });
  for (const { resetsAtMs, message = 'limit' } of errors) {
    projection.accept({ kind: 'error', payload: { message, error: { code: 'RATE_LIMITED', message }, ...(resetsAtMs !== undefined && { resetsAtMs }) } });
  }
  if (end) projection.accept({ kind: 'error', payload: { message: '', failure: { code: 'RATE_LIMITED' } as never } });
  const status = projection.finish({ status: 'failed' }).events.find((event) => event.kind === 'status');
  assert(status?.kind === 'status');
  return status.label;
}

test('the notice says when the limit resets, in the chosen language, with the day when it is not today', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: noon });
  bindNoticeLanguage(() => 'en-US');
  const today = new Date(noon + 3 * hour);
  assert.equal(reply([{ resetsAtMs: today.getTime() }]),
    `${failureCopy.limit} It was set to reset at ${today.toLocaleTimeString('en-US', clock)}.`);
  const later = new Date(noon + 50 * hour);
  assert.equal(reply([{ resetsAtMs: later.getTime() }]),
    `${failureCopy.limit} It was set to reset on ${later.toLocaleString('en-US', { month: 'short', day: 'numeric', ...clock })}.`);
  bindNoticeLanguage(() => 'de-DE');
  assert.match(reply([{ resetsAtMs: today.getTime() }]), /reset at 15:00\.$/u);
});

test('the time is kept when the first error or the end event lacks it', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: noon });
  const resetsAtMs = noon + hour;
  assert.equal(reply([{}, { resetsAtMs }], true), limitNotice(resetsAtMs));
  assert.equal(reply([{ resetsAtMs }, {}], true), limitNotice(resetsAtMs));
  assert.notEqual(limitNotice(resetsAtMs), failureCopy.limit);
});

test('a missing, unusable, past or far time leaves the notice as it was', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: noon });
  for (const resetsAtMs of [undefined, Number.NaN, Number.POSITIVE_INFINITY, noon, noon - hour, noon + 8 * 24 * hour + 1]) {
    assert.equal(reply([{ resetsAtMs }]), failureCopy.limit);
  }
});

test('a notice with a time still offers another engine', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: noon });
  const message = limitNotice(noon + hour);
  assert(engineFailure({ message }));
});
