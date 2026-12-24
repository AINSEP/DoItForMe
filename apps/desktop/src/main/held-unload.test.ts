import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { it } from 'node:test';
import { bindHeldUnload } from './window.ts';

const channel = 'difm:window:unload-settled';

function held() {
  const calls: string[] = [];
  const window = Object.assign(new EventEmitter(), {
    close: () => { calls.push('close'); },
    webContents: { reload: () => { calls.push('reload'); } },
  });
  const ipc = new EventEmitter();
  bindHeldUnload(window as never, ipc as never);
  const close = (defaultPrevented = false) => window.emit('close', { defaultPrevented });
  const settle = (saved: boolean, sender: unknown = window.webContents) => ipc.emit(channel, { sender }, { saved });
  return { window, ipc, calls, close, settle };
}

it('reloads a window that held a reload until its note was saved', () => {
  const { calls, settle } = held();
  settle(true);
  assert.deepEqual(calls, ['reload']);
});

it('closes a window that held a close, and reloads on the next reload', () => {
  const { calls, close, settle } = held();
  close();
  settle(true);
  settle(true);
  assert.deepEqual(calls, ['close', 'reload']);
});

it('forgets a close whose save failed, so a later reload still reloads', () => {
  const { calls, close, settle } = held();
  close();
  settle(false);
  assert.deepEqual(calls, []);
  settle(true);
  assert.deepEqual(calls, ['reload']);
});

it('does not count a close another owner held back, or listen to another page', () => {
  const { calls, close, settle } = held();
  close(true);
  settle(true, {});
  assert.deepEqual(calls, []);
  settle(true);
  assert.deepEqual(calls, ['reload']);
});

it('stops listening once the window is closed', () => {
  const { window, ipc } = held();
  window.emit('closed');
  assert.equal(ipc.listenerCount(channel), 0);
});

it('tells a waiting quit that the page kept its window', () => {
  const window = Object.assign(new EventEmitter(), { close: () => {}, webContents: { reload: () => {} } });
  const ipc = new EventEmitter();
  const held = bindHeldUnload(window as never, ipc as never);
  let refused = 0;
  const off = held.onRefused(() => { refused++; });
  ipc.emit(channel, { sender: window.webContents }, { saved: false });
  off();
  ipc.emit(channel, { sender: window.webContents }, { saved: false });
  assert.equal(refused, 1);
});
