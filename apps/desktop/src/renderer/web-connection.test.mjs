import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { decode, encode } from '@msgpack/msgpack';
import { webBridge } from '../contracts/web-transport.ts';
import { TRASH_CHANNELS } from '../contracts/trash.ts';
import { hasBrowserBridge, installBrowserBridge } from './web/browser-bridge.ts';

function browser(t, respond) {
  const dom = new JSDOM('<meta name="difm-local-token" content="fixture">', { url: 'http://localhost/' });
  const win = dom.window;
  const requests = [];
  const sockets = [];
  const previous = { window: globalThis.window, WebSocket: globalThis.WebSocket, fetch: globalThis.fetch };
  globalThis.window = win;
  globalThis.WebSocket = class {
    constructor() { sockets.push(this); }
    close() { this.onclose(); }
  };
  globalThis.fetch = async (url, options) => {
    requests.push({ url, body: decode(options.body), headers: options.headers });
    return respond();
  };
  t.after(() => {
    win.close();
    Object.assign(globalThis, previous);
    if (!previous.window) delete globalThis.window;
  });
  installBrowserBridge({ win });
  const emit = (message) => sockets[0].onmessage({ data: encode(message) });
  return { win, sockets, requests, emit };
}

function response(payload) {
  return new Response(encode(payload), { headers: { 'content-type': webBridge.binaryType } });
}

test('browser restoration waits for its tab and sends exactly the reviewed Trash IDs', async (t) => {
  const value = { completed: ['one'], failed: [] };
  const { win, sockets, requests, emit } = browser(t, () => response({ value }));
  assert.equal(hasBrowserBridge(win), true);
  installBrowserBridge({ win });
  assert.equal(sockets.length, 1);
  const pending = win.difm.trash.restore({ ids: ['one'] });
  assert.equal(requests.length, 0);
  emit({ kind: 'ready', tab: 'fixture-tab' });
  assert.deepEqual(await pending, value);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].headers.get(webBridge.tabHeader), 'fixture-tab');
  assert.deepEqual(requests[0].body.input, { action: 'restore', input: { ids: ['one'] } });
});

test('browser Trash refresh subscriptions detach independently and a failed restore retains its error code', async (t) => {
  const { win, emit } = browser(t, () => response({ error: 'Record changed', code: 'CHANGED' }));
  emit({ kind: 'ready', tab: 'fixture-tab' });
  const first = t.mock.fn();
  const second = t.mock.fn();
  const off = win.difm.trash.onChanged({ listener: first });
  win.difm.trash.onChanged({ listener: second });
  const update = { kind: 'event', channel: TRASH_CHANNELS.changed, args: [] };
  emit(update);
  off();
  emit(update);
  assert.equal(first.mock.callCount(), 1);
  assert.equal(second.mock.callCount(), 2);
  await assert.rejects(win.difm.trash.restore({ ids: ['old'] }), { message: 'Record changed', code: 'CHANGED' });
});
