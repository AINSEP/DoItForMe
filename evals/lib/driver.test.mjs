import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { confirmAppDialog, openSurface, pickEngine, send, whileBusy } from './drive.mjs';
import { clickDecision, pollApproval } from './turn-approval.mjs';
import { waitForEngine } from './preflight.mjs';
import { waitFor } from './server.mjs';

function launch(exit, build = false) {
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
  return waitFor({ child, timeoutMs: 5000, what: 'fixture', logFile: 'log', test: build ? undefined : ({ text }) => text === 'ready',
    pause: async () => { child.stdout.emit('data', 'ready'); exit(child); } });
}

test('errors, exits and signals beat buffered ready text, only a build accepts clean exit', async () => {
  const clean = (child) => { child.exitCode = 0; };
  await assert.rejects(launch(clean), /exited early/u);
  await assert.rejects(launch((child) => { child.signalCode = 'SIGTERM'; }), /SIGTERM/u);
  await assert.rejects(launch((child) => child.emit('error', new Error('spawn'))), /could not start/u);
  await assert.rejects(launch((child) => child.emit('exit', 1, null), true), /exited early/u);
  await launch(clean, true);
  await launch(() => undefined);
});

test('bounded startup targets the selected engine and propagates failure', async () => {
  const page = { async waitForFunction(_fn, engine, options) {
    assert.equal(engine, 'antigravity');
    assert.equal(options.timeout, 42);
    throw new Error('timeout');
  } };
  await assert.rejects(waitForEngine(page, 'agy', 42), (error) => error.cause.message === 'timeout' && /agy.*0.042s/u.test(error.message));
});

test('failed clicks need a persisted decision or confirmed bridge delivery', async () => {
  const control = { click: async () => { throw new Error('detached'); } };
  const page = { evaluate: async () => 'id', locator: () => control };
  assert.equal(await confirmAppDialog({ page }), false);
  const pending = { cardId: 'id' };
  const state = { readPending: async () => null };
  await assert.rejects(clickDecision(state, pending, control), (error) =>
    error.message === 'The approval control did not respond to the click.' && /detached/u.test(error.cause.message));
  const pauses = [];
  const sleep = async (ms) => { pauses.push(ms); };
  let reads = 0;
  assert.equal(await clickDecision({ ...state, sleep, hasReceipt: () => ++reads === 3 }, pending, control), 'receipt');
  assert.deepEqual(pauses, [250, 250]);
  pauses.length = 0;
  await assert.rejects(clickDecision({ ...state, sleep, hasReceipt: () => false }, pending, control), /did not respond/u);
  assert.equal(pauses.reduce((total, ms) => total + ms, 0), 2000);
});

test('a click that already reached the app is never resubmitted, even with another way to answer', async () => {
  let delivered = 0;
  const control = { click: async () => { throw new Error('timeout'); }, isEnabled: async () => true };
  const state = { readPending: async () => null, hasReceipt: () => true, bridge: async () => { delivered++; return { delivered: true }; } };
  assert.equal(await clickDecision(state, { cardId: 'id' }, control, 'synthetic answer'), 'receipt');
  assert.equal(delivered, 0);
});

test('dock uses the visible launcher by stable ID only when closed', async () => {
  let open = false;
  let clicks = 0;
  const page = { url: () => 'http://localhost/#/tasks', waitForTimeout() {}, locator(selector) {
    assert.match(selector, /:visible/u);
    return { first: () => ({ isVisible: async () => open, waitFor() {}, click() {
      assert.match(selector, /aria-controls="difm-assistant"/u);
      clicks++;
      open = true;
    } }) };
  } };
  await openSurface({ page, surface: 'dock' });
  await openSurface({ page, surface: 'dock' });
  assert.equal(clicks, 1);
});

test('busy follow-up and normal sends await the pre-submit hook', async () => {
  const calls = [];
  const state = { beforePrompt: async () => { await Promise.resolve(); calls.push('ready'); },
    sec: { locator: () => ({ waitFor() {}, click() {}, fill: (text) => calls.push(text), press() {} }) } };
  await send({ ...state, text: 'first' });
  await whileBusy(state, { whileBusy: 'send', nextPrompt: 'second' }, {});
  assert.deepEqual(calls, ['ready', 'first', 'ready', 'second']);
});

test('a failed legacy approval button records no decision', async () => {
  const approvals = [];
  const locator = { async click() { throw new Error('detached'); } };
  const state = { approvals, kind: 'approved', autoApprove: true, readPending: () => null,
    buttons: () => [{ locator, text: 'Confirm', name: 'Confirm' }] };
  await assert.rejects(pollApproval(state), /detached/u);
  assert.deepEqual(approvals, []);
});

test('the external driver refuses a syntactically valid absent model before selecting it', async () => {
  const page = { waitForFunction() {}, evaluate(_fn, { path }) {
    assert.deepEqual(path, ['chat', 'listAgents']);
    return Promise.resolve([{ id: 'external-driver', available: true, models: [{ id: 'provider/one' }] }]);
  } };
  await assert.rejects(pickEngine({ page, engine: 'external-driver', model: 'provider/two' }),
    { code: 'EVAL_MODEL_UNVERIFIED' });
});

test('a rejected isolation hook prevents the queued send', async () => {
  const state = { beforePrompt: async () => { throw new Error('isolation'); },
    sec: { locator: (selector) => {
      assert.match(selector, /stop/u);
      return { waitFor() {} };
    } } };
  await assert.rejects(whileBusy(state, { whileBusy: 'send', nextPrompt: 'second' }, {}), /isolation/u);
});
