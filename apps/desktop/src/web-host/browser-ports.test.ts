import assert from 'node:assert/strict';
import test from 'node:test';
import type { MessageBoxOptions } from 'electron';
import type { BrowserAction } from '../contracts/web-transport.ts';
import { createBrowserPorts } from './browser-ports.ts';

function harness({ accepted = true, connected = true }: { accepted?: boolean; connected?: boolean } = {}) {
  const actions: BrowserAction[] = [];
  const client = { action: async ({ action }: { action: BrowserAction; signal: AbortSignal }) => {
    actions.push(action);
    return accepted;
  } };
  const clients = { latest: () => connected ? client : undefined, onClick: () => {} };
  const ports = createBrowserPorts({
    ipc: { current: () => connected ? { client } : undefined } as unknown as Parameters<typeof createBrowserPorts>[0]['ipc'],
    clients: clients as unknown as Parameters<typeof createBrowserPorts>[0]['clients'],
  });
  return { dialog: ports.dialog, actions };
}

const question: MessageBoxOptions = { type: 'question', title: 'Share Chrome tab', message: 'Let AI assist?', buttons: ['Cancel', 'Allow this tab'] };

test('the web host forwards a question to the authenticated tab instead of an OS dialog', async () => {
  const { dialog, actions } = harness();
  const result = await dialog.showMessageBox(question);
  assert.equal(result.response, 1);
  assert.equal(result.checkboxChecked, false);
  assert.equal(actions.length, 1);
  const action = actions[0];
  assert.equal(action?.type, 'confirm');
  if (action?.type !== 'confirm') return;
  assert.equal(action.title, 'Share Chrome tab');
  assert.equal(action.message, 'Let AI assist?');
  assert.equal(action.accept, 'Allow this tab');
  assert.equal(action.cancel, 'Cancel');
  assert.equal(action.presentation, 'dialog');
});

test('a tab that declines the question answers no', async () => {
  const { dialog } = harness({ accepted: false });
  assert.equal((await dialog.showMessageBox(question)).response, 0);
});

test('without a connected tab the question is declined', async () => {
  const { dialog, actions } = harness({ connected: false });
  assert.equal((await dialog.showMessageBox(question)).response, 0);
  assert.equal(actions.length, 0);
});
