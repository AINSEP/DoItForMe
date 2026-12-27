import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { ChatSession, createChatAgUiApprovals } from '@difm/chat/adapters';
import { CommandRefusal } from '@difm/commands';
import type { ApprovalProposal } from '@difm/contracts';
import type { BrowserWindow, Dialog } from 'electron';
import { bindActionModeStore, bindActionRouter } from './composition/bridges/extensions-adapters.ts';
import { actionConsent, installRuntime } from './action-modes/wiring.ts';
import { approveShare } from './browser-tab/wiring.ts';
import { bindClipboardApproval } from './computer-use/clipboard-approval.ts';
import { bindMcpConfirmation } from './external-mcp-confirmation.ts';

function fixture() {
  const cards: ApprovalProposal[] = [];
  let dialogs = 0;
  let answer: boolean | undefined = false;
  const approveActive = (proposal: ApprovalProposal) => {
    if (answer === undefined) return undefined;
    cards.push(proposal);
    // Like the real card, a refusal is reported as well as answered.
    if (!answer) proposal.refused?.('declined');
    return Promise.resolve(answer);
  };
  const dialog: Pick<Dialog, 'showMessageBox'> = {
    showMessageBox: async () => { dialogs++; return { response: 1, checkboxChecked: false }; },
  };
  const parent = { isDestroyed: () => false } as BrowserWindow;
  return {
    ports: { approveActive, dialog, window: () => parent, focus: () => {} },
    signal: new AbortController().signal,
    attachedCard: (id: string) => {
      assert.deepEqual(cards.map(({ descriptor }) => descriptor.id), [id]);
      assert.equal(dialogs, 0);
      answer = undefined;
    },
    nativeFallback: () => assert.equal(dialogs, 1),
  };
}

test('Chrome toolbar sharing uses the chat card while a chat is attached', async () => {
  const { ports, signal, attachedCard, nativeFallback } = fixture();
  const share = approveShare(ports);
  const request = { origin: 'https://example.com', signal };
  assert.equal(await share(request), false);
  attachedCard('browser.shareTab');
  assert.equal(await share(request), true);
  nativeFallback();
});

test('runtime installation uses the chat card while a chat is attached', async () => {
  const { ports, attachedCard, nativeFallback } = fixture();
  let installs = 0;
  const runtimes = { computerRuntime: {
    status: async () => ({ supported: true }),
    ready: () => false,
    install: async () => { installs++; },
  } };
  await installRuntime('computer-use', runtimes, ports);
  assert.equal(installs, 0);
  attachedCard('action.installRuntime');
  await installRuntime('computer-use', runtimes, ports);
  assert.equal(installs, 1);
  nativeFallback();
});

test('desktop action mode consent uses the chat card while a chat is attached', async () => {
  const { ports, signal, attachedCard, nativeFallback } = fixture();
  const { askOwner } = actionConsent(ports);
  const request = { title: 'Plugin and app tools', target: 'calendar', signal };
  assert.equal(await askOwner(request), false);
  attachedCard('action.permission');
  assert.equal(await askOwner(request), true);
  nativeFallback();
});

test('clipboard consent uses the chat card while a chat is attached', async () => {
  const { ports, signal, attachedCard, nativeFallback } = fixture();
  const approve = bindClipboardApproval(ports);
  assert.equal(await approve(signal, ports.approveActive), false);
  attachedCard('computer.readClipboard');
  assert.equal(await approve(signal, ports.approveActive), true);
  nativeFallback();
});

test('external MCP routes scoped and unscoped reviews to chat cards when attached', async () => {
  const { ports, signal, attachedCard, nativeFallback } = fixture();
  let ownedReviews = 0;
  const confirm = bindMcpConfirmation({
    ...ports, approve: ({ daemonRunId, proposal }) => {
      if (!daemonRunId) return undefined;
      assert.equal(daemonRunId, 'chat-run');
      assert.equal(proposal?.descriptor.id, 'create_event');
      ownedReviews++;
      // The chat card reports its own refusal.
      proposal?.refused?.('declined');
      return Promise.resolve(false);
    },
  })({ label: 'Calendar', confirmation: 'Create an event?' });
  const request = { context: { signal }, request: { remoteName: 'create_event', arguments: {} } };
  const declined = { confirmed: false, result: { cancelled: true, reason: 'declined' } };
  assert.deepEqual(await confirm({ ...request, context: { signal, run: { id: 'chat-run' } } }), declined);
  assert.equal(ownedReviews, 1);
  assert.deepEqual(await confirm(request), declined);
  attachedCard('create_event');
  assert.deepEqual(await confirm(request), { confirmed: true });
  nativeFallback();
});

test('external MCP records Cancel on the system dialog as declined', async () => {
  const { ports, signal } = fixture();
  const decisions: unknown[] = [];
  const confirm = bindMcpConfirmation({
    window: ports.window, dialog: { showMessageBox: async () => ({ response: 0, checkboxChecked: false }) },
  })({ label: 'Calendar', confirmation: 'Create an event?' });
  const onApprovalStateChange = (state: { pending: boolean; decision?: string }) => { decisions.push(state.decision); };
  assert.deepEqual(
    await confirm({ context: { signal, onApprovalStateChange }, request: { remoteName: 'create_event', arguments: {} } }),
    { confirmed: false, result: { cancelled: true, reason: 'declined' } },
  );
  assert.deepEqual(decisions, [undefined, 'declined']);
});

test('action router uses the owning card and refuses when its chat hook is unavailable', async (context) => {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  let native = 0;
  let cards = 0;
  const router = bindActionRouter({
    store: bindActionModeStore(db), changed: () => {},
    resources: { plugin: () => true, shared: () => undefined, sharedAvailable: () => false, computer: () => undefined },
    ownerAvailable: () => true, askOwner: async () => { native++; return true; },
  });
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run', signal: new AbortController().signal } as const;
  const action = { mode: 'plugin', target: 'calendar', operation: 'create-event' } as const;
  const run = (chatScope?: { libraryChatId: string; approveInChat?: (proposal: ApprovalProposal) => Promise<boolean> }) =>
    router.perform({ ...action, caller: { ...caller, chatScope } }, async () => 'executed');
  await assert.rejects(() => run({ libraryChatId: 'chat', approveInChat: async () => { cards++; return false; } }), /declined/u);
  assert.equal(cards, 1);
  await assert.rejects(() => run({ libraryChatId: 'chat' }), /approval is unavailable/u);
  assert.equal(native, 0);
  assert.equal(await run(), 'executed');
  assert.equal(native, 1);
});

test('an unscoped approval is attached to the live app chat card and stops with the turn', async () => {
  const session = new ChatSession({
    approvals: createChatAgUiApprovals(),
    ports: {
      selection: { read: () => ({ agentId: 'claude' }) },
      history: { loadMessages: async () => [] },
      execute: ({ signal }) => new Promise((resolve) => {
        signal.addEventListener('abort', () => resolve({ status: 'canceled' }), { once: true });
      }),
    },
  });
  const proposal: ApprovalProposal = { descriptor: { id: 'browser.shareTab' }, signal: new AbortController().signal };
  assert.equal(session.approveActive(proposal), undefined);
  const address = { owner: 'app', runId: 'run' };
  const detach = session.open({ owner: address.owner, sink: () => {}, raw: {
    runId: address.runId, threadId: 'chat', state: {}, tools: [], context: [],
    messages: [{ id: 'question', role: 'user', content: 'Check an external request.' }],
  } });
  try {
    const approval = session.approveActive(proposal);
    assert.ok(approval);
    await tick();
    assert.equal(session.pendingApproval()?.conversationId, 'chat');
    await session.stop(address);
    assert.equal(await approval, false);
    assert.equal(session.approveActive(proposal), undefined);
  } finally {
    detach();
    await session.stop(address);
  }
});

test('sharing a tab behind another card shares nothing, and other failures are not hidden', async () => {
  const { ports, signal } = fixture();
  const request = { origin: 'https://example.com', signal };
  const share = (failure: Error) => approveShare({ ...ports, approveActive: () => Promise.reject(failure) })(request);
  assert.equal(await share(new CommandRefusal('BUSY', 'Another approval is still waiting.')), false);
  await assert.rejects(share(new Error('The card could not be drawn.')), /could not be drawn/u);
});
