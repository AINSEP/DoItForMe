import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrowserWindow, Dialog, MessageBoxOptions } from 'electron';
import type { ApprovalProposal, AskChatApproval } from '@difm/contracts';
import { approveClipboardShare } from './clipboard-approval.ts';

const owner = () => ({ isDestroyed: () => false }) as unknown as BrowserWindow;

function nativeDialog(response = 1) {
  const shown: MessageBoxOptions[] = [];
  const dialog = { showMessageBox: async (_window: BrowserWindow, options: MessageBoxOptions) => {
    shown.push(options);
    return { response, checkboxChecked: false };
  } } as unknown as Pick<Dialog, 'showMessageBox'>;
  return { dialog, shown };
}

test('clipboard sharing asks in the chat card when the turn has one', async () => {
  const { dialog, shown } = nativeDialog();
  const asked: ApprovalProposal[] = [];
  const ask: AskChatApproval = async (proposal) => { asked.push(proposal); return true; };
  assert.equal(await approveClipboardShare({ ask, owner, dialog, signal: new AbortController().signal }), true);
  assert.equal(shown.length, 0);
  assert.equal(asked.length, 1);
  assert.equal(asked[0]?.descriptor.id, 'computer.readClipboard');
  assert.equal(asked[0]?.descriptor.metadata?.actionVerb, 'Share once');
});

test('clipboard sharing falls back to the native prompt without a chat approval', async () => {
  const { dialog, shown } = nativeDialog(1);
  assert.equal(await approveClipboardShare({ owner, dialog, signal: new AbortController().signal }), true);
  assert.equal(shown.length, 1);
  assert.equal(shown[0]?.title, 'Share clipboard text?');
});

test('declining the native clipboard prompt does not share', async () => {
  const { dialog } = nativeDialog(0);
  assert.equal(await approveClipboardShare({ owner, dialog, signal: new AbortController().signal }), false);
});

test('clipboard sharing prompts only for a live window and request', async () => {
  const { dialog, shown } = nativeDialog();
  assert.equal(await approveClipboardShare({ owner: () => undefined, dialog, signal: new AbortController().signal }), false);
  const aborted = new AbortController();
  aborted.abort();
  assert.equal(await approveClipboardShare({ owner, dialog, signal: aborted.signal }), false);
  assert.equal(shown.length, 0);
});
