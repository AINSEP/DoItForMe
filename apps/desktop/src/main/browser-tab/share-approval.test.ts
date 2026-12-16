import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrowserWindow, Dialog, MessageBoxOptions } from 'electron';
import { approveShare } from './share-approval.ts';

const parent = { isDestroyed: () => false } as unknown as BrowserWindow;

function harness(response = 1) {
  const shown: MessageBoxOptions[] = [];
  let focused = 0;
  const dialog = { showMessageBox: async (_window: BrowserWindow, options: MessageBoxOptions) => {
    shown.push(options);
    return { response, checkboxChecked: false };
  } } as unknown as Pick<Dialog, 'showMessageBox'>;
  const share = approveShare({ dialog, window: () => parent, focus: () => { focused++; } });
  return { share, shown, focused: () => focused };
}

test('Chrome tab sharing asks with the native prompt because it starts outside a chat turn', async () => {
  const { share, shown, focused } = harness(1);
  assert.equal(await share({ origin: 'https://example.com', signal: new AbortController().signal }), true);
  assert.equal(focused(), 1);
  assert.equal(shown.length, 1);
  assert.equal(shown[0]?.title, 'Share Chrome tab');
  assert.match(shown[0]?.detail ?? '', /https:\/\/example\.com/u);
});

test('cancelling the native share prompt keeps the tab unshared', async () => {
  const { share } = harness(0);
  assert.equal(await share({ origin: 'https://example.com', signal: new AbortController().signal }), false);
});

test('Chrome tab sharing prompts only for a live window and request', async () => {
  let shown = 0;
  const dialog = { showMessageBox: async () => { shown++; return { response: 1, checkboxChecked: false }; } } as unknown as Pick<Dialog, 'showMessageBox'>;
  const focus = () => {};
  const withoutWindow = approveShare({ dialog, window: () => undefined, focus });
  assert.equal(await withoutWindow({ origin: 'https://example.com', signal: new AbortController().signal }), false);
  const destroyed = approveShare({ dialog, window: () => ({ isDestroyed: () => true }) as unknown as BrowserWindow, focus });
  assert.equal(await destroyed({ origin: 'https://example.com', signal: new AbortController().signal }), false);
  const aborted = new AbortController();
  aborted.abort();
  const withWindow = approveShare({ dialog, window: () => parent, focus });
  assert.equal(await withWindow({ origin: 'https://example.com', signal: aborted.signal }), false);
  assert.equal(shown, 0);
});
