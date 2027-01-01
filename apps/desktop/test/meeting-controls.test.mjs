import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement, Fragment } from 'react';
import { useMeetingControls } from '../../../plugins/agent/meetings/src/react/index.ts';
import { mount, ui } from '../src/renderer/workflow-fixture.mjs';

const saved = { phase: 'saved', id: 'first', file: { name: 'Discussion', reference: 'audio' } };
const transcript = { status: 'saved', reference: 'text', name: 'Transcript' };

async function recording(t, status, run) {
  const dock = [];
  const requests = [];
  const bridge = { async run(input) { requests.push(input); return run(input); } };
  const ports = {
    ...ui, useRecording: () => status, notesError: ({ error }) => error.message,
    DialogForm: ({ children, actions, onSubmit }) => createElement('form', { onSubmit }, children, actions),
  };
  let controls;
  function Surface() {
    controls = useMeetingControls(bridge, false, (show) => dock.push(show), ports);
    return createElement(Fragment, null, controls.composer.message, controls.composer.indicator, controls.dialogs);
  }
  const view = await mount(t, Surface, {});
  view.window.HTMLDialogElement.prototype.showModal ??= function show() { this.open = true; };
  const choose = (name) => act(async () => { controls.composer.select('meeting-' + name); });
  const actions = () => controls.composer.group.items.map((item) => item.id);
  return { ...view, requests, dock, choose, actions, review: () => controls.review };
}

test('a recording discard requires confirmation and declining preserves the saved recording', async (t) => {
  const { choose, click, requests, main } = await recording(t, saved, async () => ({}));
  await choose('discard');
  await click('Decline');
  assert.deepEqual(requests, []);
  await choose('discard');
  await click('Discard recording');
  assert.deepEqual(requests, [{ action: 'discard', id: 'first' }]);
  assert.equal(main.querySelector('dialog'), null);
});

test('a transcription needs a connected provider and does not upload when none is available', async (t) => {
  const { choose, button, requests } = await recording(t, saved, async () => [{ id: 'offline', connected: false }]);
  await choose('transcribe');
  assert.equal(button('Continue').disabled, true);
  assert.deepEqual(requests, [{ action: 'providers' }]);
});

test('a saved transcript becomes reviewable in chat only after the person chooses to share it', async (t) => {
  const { choose, click, requests, dock, actions, review } = await recording(t, saved,
    async ({ action }) => action === 'providers' ? [{ id: 'local', name: 'Test', connected: true }] : transcript);
  await choose('transcribe');
  await click('Continue');
  assert.deepEqual(requests[1], { action: 'transcribe', id: 'first', provider: 'local' });
  assert.ok(actions().includes('meeting-review'));
  assert.equal(review(), undefined);
  assert.deepEqual(dock, []);
  await choose('review');
  assert.deepEqual(dock, [true]);
  assert.deepEqual(review().file, transcript);
  await act(async () => review().done());
  assert.equal(review(), undefined);
});

test('a declined recording start is informational while a later microphone failure is an alert', async (t) => {
  const messages = ['Command approval was declined, so nothing ran.', 'Microphone unavailable'];
  const { main, choose } = await recording(t, { phase: 'idle' }, async () => { throw new Error(messages.shift()); });
  await choose('start');
  assert.match(main.querySelector('[role=status]').textContent, /declined/u);
  await choose('start');
  assert.equal(main.querySelector('[role=alert]').textContent, 'Microphone unavailable');
});

test('a pending stop prevents a second stop on the same recording', async (t) => {
  const pending = Promise.withResolvers();
  const { choose, requests } = await recording(t, { phase: 'recording', id: 'current', startedAt: Date.now() }, () => pending.promise);
  await choose('stop');
  await choose('stop');
  assert.deepEqual(requests, [{ action: 'stop', id: 'current' }]);
  await act(async () => pending.resolve({}));
});
