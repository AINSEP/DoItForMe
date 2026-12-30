import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserRunGuidance, describeBrowserControl, withdrawAinsep } from './desktop-browser-policy.ts';

test('AINSEP that did not connect is taken back from the run and the assistant is told', () => {
  const scope: Parameters<typeof withdrawAinsep>[0] = { browserControl: 'ainsep' };
  assert.match(withdrawAinsep(scope) ?? '', /AINSEP is not connected right now/u);
  assert.equal(scope?.browserControl, 'none');
  assert.equal(describeBrowserControl('none').status, 'unavailable');
});

test('a turn that was not planned with AINSEP keeps its browser and gets no notice', () => {
  const scope: Parameters<typeof withdrawAinsep>[0] = { browserControl: 'playwright' };
  assert.equal(withdrawAinsep(scope), undefined);
  assert.equal(scope?.browserControl, 'playwright');
  assert.equal(withdrawAinsep(null), undefined);
});

test('interactive visual guidance asks the assistant to look only when a browser is selected', () => {
  for (const browserControl of ['ainsep', 'claude-in-chrome', 'codex-browser', 'playwright'] as const) {
    const guidance = browserRunGuidance({ browserChat: true, browserControl });
    assert.match(guidance, /take screenshots/iu);
    assert.match(guidance, /If the tools and player permit it, step through the video and capture frames/u);
    assert.match(guidance, /Try this yourself before saying you cannot see it or watch it/u);
  }
  const unavailable = browserRunGuidance({ browserChat: true, browserControl: 'none' });
  assert.match(unavailable, /Do not claim you looked at a page, image or video/u);
  assert.doesNotMatch(unavailable, /take screenshots/iu);
});
