import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrowserWindow, Dialog, MessageBoxOptions } from 'electron';
import type { ApprovalRelayRequest } from '@difm/contracts';
import { bindMcpConfirmation } from './external-mcp-confirmation.ts';

type Approve = NonNullable<Parameters<typeof bindMcpConfirmation>[0]['approve']>;
const parent = { isDestroyed: () => false } as unknown as BrowserWindow;

function harness({ approve, response = 0 }: { approve?: Approve; response?: number } = {}) {
  const native: MessageBoxOptions[] = [];
  const dialog = { showMessageBox: async (_window: BrowserWindow, options: MessageBoxOptions) => {
    native.push(options);
    return { response, checkboxChecked: false };
  } } as unknown as Pick<Dialog, 'showMessageBox'>;
  const review = bindMcpConfirmation({ dialog, window: () => parent, approve, t: (key) => key })({
    label: 'MCP server', confirmation: 'Send this request?',
  });
  const context = (signal = new AbortController().signal) => ({ signal, run: { id: 'run-1' }, onApprovalStateChange: () => {} });
  const request = { arguments: { text: 'hello' }, remoteName: 'echo.send', toolId: 'echo.send', destructive: false, connectionLabel: 'Echo', inputSchema: {} };
  return { native, ask: (signal?: AbortSignal) => review({ context: context(signal), request }) };
}

test('an MCP confirmation is answered by the chat card when a chat approves it', async () => {
  const relays: ApprovalRelayRequest[] = [];
  const { native, ask } = harness({ approve: (input) => { relays.push(input); return Promise.resolve(true); } });
  const result = await ask();
  assert.equal(result.confirmed, true);
  assert.equal(native.length, 0);
  assert.equal(relays.length, 1);
  assert.equal(relays[0]?.daemonRunId, 'run-1');
  assert.equal(relays[0]?.proposal?.descriptor.id, 'echo.send');
});

test('a chat decline is final and does not open the native prompt', async () => {
  const { native, ask } = harness({ approve: () => Promise.resolve(false) });
  const result = await ask();
  assert.equal(result.confirmed, false);
  assert.equal(native.length, 0);
});

test('the native prompt is the fallback only when no chat owns the approval', async () => {
  const { native, ask } = harness({ approve: () => undefined, response: 1 });
  const result = await ask();
  assert.equal(result.confirmed, true);
  assert.equal(native.length, 1);
  assert.equal(native[0]?.title, 'Confirm MCP server request');
});

test('the native prompt is used when no chat approval is wired', async () => {
  const { native, ask } = harness({ response: 0 });
  const result = await ask();
  assert.equal(result.confirmed, false);
  assert.equal(native.length, 1);
});

test('an aborted request asks nowhere', async () => {
  const aborted = new AbortController();
  aborted.abort();
  const { native, ask } = harness({ approve: () => Promise.resolve(true) });
  const result = await ask(aborted.signal);
  assert.equal(result.confirmed, false);
  assert.equal(native.length, 0);
});
