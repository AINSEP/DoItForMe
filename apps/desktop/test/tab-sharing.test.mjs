import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import './companion-imports.mjs';

function event() {
  return { addListener(fn) { this.emit = fn; } };
}

const tab = { id: 3, url: 'https://example.test/notes', status: 'complete' };
const messages = [];
const calls = [];
const port = { onDisconnect: event(), onMessage: event(), postMessage: (message) => messages.push(message), disconnect() {} };
const runtime = { onMessage: event(), connectNative: () => port, id: 'fixture', getURL: (file) => 'chrome-extension://fixture/' + file };
const tabs = { onRemoved: event(), onReplaced: event(), onUpdated: event(), query: async () => [tab], get: async () => tab,
  async sendMessage(id, message) { calls.push([id, message.method]); return { status: 'ok' }; } };

test.before(async () => {
  globalThis.chrome = { runtime, tabs, action: { async setBadgeText() {} }, debugger: { onDetach: event() },
    scripting: { executeScript: async () => [{ documentId: 'page' }] } };
  await import('../../chrome-extension/background.mjs');
});
test.after(() => { delete globalThis.chrome; });

function popup(action) {
  return new Promise((resolve) => runtime.onMessage.emit({ action, channel: 'difm-tab-popup', tabId: tab.id },
    { id: runtime.id, url: runtime.getURL('popup.html') }, resolve));
}
async function native(message) {
  port.onMessage.emit(message);
  await setImmediate();
}
test.afterEach(async () => {
  await popup('stop');
  messages.length = calls.length = 0;
});

test('sharing waits for desktop approval and a denial leaves the tab untouched and available to retry', async () => {
  assert.equal((await popup('share')).status, 'approval');
  assert.equal(messages[0].origin, 'https://example.test');
  await native({ type: 'denied', message: 'Cancelled' });
  const state = await popup('status');
  assert.equal(state.canShare, true);
  assert.equal(state.message, 'Cancelled');
  assert.deepEqual(calls, []);
});

test('a manual handoff pauses a shared tab until Resume and navigating away ends the share', async () => {
  await popup('share');
  await native({ type: 'approved' });
  assert.equal((await popup('status')).status, 'active');
  await native({ type: 'request', id: 'r', method: 'handoff', reason: 'submit' });
  const paused = await popup('status');
  assert.equal(paused.canResume, true);
  assert.match(paused.instruction, /submit it yourself/u);
  assert.equal((await popup('resume')).status, 'active');
  assert.deepEqual(calls.map(([, method]) => method), ['activate', 'pause', 'resume']);
  const url = 'https://another.example.test/';
  tabs.onUpdated.emit(tab.id, { url }, { ...tab, url });
  assert.equal((await popup('status')).status, 'idle');
  assert.match((await popup('status')).message, /left the shared site/u);
});

test('losing the native app during approval clears sharing and provides reconnect guidance', async () => {
  await popup('share');
  port.onDisconnect.emit();
  const state = await popup('status');
  assert.equal(state.status, 'idle');
  assert.match(state.message, /disconnected/u);
  assert.equal((await popup('share')).status, 'approval');
});

test('closing another tab leaves sharing alone and replacing the shared tab ends it', async () => {
  await popup('share');
  await native({ type: 'approved' });
  tabs.onRemoved.emit(12);
  assert.equal((await popup('status')).status, 'active');
  tabs.onReplaced.emit(4, tab.id);
  assert.equal((await popup('status')).status, 'idle');
});
