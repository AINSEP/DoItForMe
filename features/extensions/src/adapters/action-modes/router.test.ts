import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApprovalProposal, AskChatApproval } from '@difm/contracts';
import { bindActionRouter } from './router.ts';
import type { ActionModeStore } from './store.ts';
import type { CommandCaller } from '../../tools/commands.ts';

function store() {
  const permits: { mode: string; target: string; allow: boolean }[] = [];
  const value = {
    permission: () => false,
    enabled: () => true,
    permit: (mode: string, target: string, allow: boolean) => { permits.push({ mode, target, allow }); },
    record: () => {},
  } as unknown as ActionModeStore;
  return { value, permits };
}

function caller({ approveInChat, scheduled }: { approveInChat?: AskChatApproval; scheduled?: boolean } = {}) {
  return {
    actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: 'run-1',
    signal: new AbortController().signal,
    chatScope: { externalWritesAllowed: false, ...(approveInChat && { approveInChat }), ...(scheduled && { scheduled: true }) },
  } as unknown as CommandCaller;
}

function harness({ ownerAvailable = true } = {}) {
  const native: { title: string; target: string }[] = [];
  const { value, permits } = store();
  const router = bindActionRouter({ store: value, changed: () => {}, ownerAvailable: () => ownerAvailable,
    resources: { plugin: () => true, shared: () => undefined, sharedAvailable: () => false, computer: () => undefined },
    askOwner: async ({ title, target }) => { native.push({ title, target }); return true; },
  });
  const perform = (next: CommandCaller) => router.perform({
    mode: 'plugin', target: 'difm-calendar', operation: 'calendar.list', caller: next,
  }, async () => 'ok');
  return { perform, native, permits };
}

test('action-mode consent asks in chat when the turn has an approval card', async () => {
  const asked: ApprovalProposal[] = [];
  const ask: AskChatApproval = async (proposal) => { asked.push(proposal); return true; };
  const { perform, native, permits } = harness();
  assert.equal(await perform(caller({ approveInChat: ask })), 'ok');
  assert.equal(native.length, 0);
  assert.equal(asked.length, 1);
  assert.equal(asked[0]?.descriptor.id, 'action.permission');
  assert.deepEqual(permits, [{ mode: 'plugin', target: 'difm-calendar', allow: true }]);
});

test('action-mode consent falls back to the native prompt when the turn has no card', async () => {
  const { perform, native, permits } = harness();
  assert.equal(await perform(caller()), 'ok');
  assert.deepEqual(native, [{ title: 'Plugin and app tools', target: 'difm-calendar' }]);
  assert.deepEqual(permits, [{ mode: 'plugin', target: 'difm-calendar', allow: true }]);
});

test('action-mode consent without a window is refused before any prompt', async () => {
  const { perform, native } = harness({ ownerAvailable: false });
  await assert.rejects(perform(caller()), /Settings → How the AI can act/u);
  assert.equal(native.length, 0);
});

test('background runs cannot get an action-mode prompt', async () => {
  const { perform, native } = harness();
  await assert.rejects(perform(caller({ scheduled: true })), /Settings → How the AI can act/u);
  assert.equal(native.length, 0);
});

test('a declined chat card grants nothing', async () => {
  const { perform, permits } = harness();
  await assert.rejects(perform(caller({ approveInChat: async () => false })), /declined/u);
  assert.deepEqual(permits, []);
});
