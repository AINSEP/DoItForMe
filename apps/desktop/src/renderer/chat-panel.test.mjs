import { approvalUriPrefix, approvalFormMeta, chatEventNames, chatEngineIds, engineFailureAfterStepsCode, stopAnswerEventName } from '@difm/contracts';
import { UiKitProvider } from '@jini-ai/ui/react-kit';
import { createKit, KitProvider, useOverlayContainer } from '@jini-ai/ui-kit/react';
import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement as h, useState } from 'react';
import {
  bindChatSurfaces, ChatPanel, ChatQueueBoundary, ChatQueueFooter, ChatRetry, createChatTransport,
  DesktopChatSurfaces, ChatReferencePicker, useAttachmentAccess, useSessionChats, ChatApprovalNotice,
} from '@difm/chat/react';
import { mount, ui } from './workflow-fixture.mjs';

const [editorId, writerId] = chatEngineIds;
const empty = () => null;
const readContext = () => ({ activeViewId: 'notes' });
const bindings = bindChatSurfaces({ ...ui, entries: [], usePageHash: () => '/chat',
  sandboxUrl: () => new URL('https://fixture.invalid/'), ChatSecretCard: empty });
const panelUi = {
  ...ui, followAnchor() {}, usePageHash: () => '/chat', useNarrow: () => false, readContext,
  useAgentPicker() {
    const [selection, changeSelection] = useState({ agentId: writerId });
    return { selection, changeSelection };
  },
  useSessionChats, useAgentPluginExclusions() {}, useChatAudio: () => ({}), useMeetingReview: empty,
  useAttachmentAccess: input => useAttachmentAccess({ ...input, ...ui.useI18n() }),
  createTransport: createChatTransport,
  AssistantHeader: ({ session }) => session.chats.map(({ id }) =>
    h('button', { key: id, onClick: () => session.select({ id }) }, id)),
  ChatHistory: empty, ChatSkillMark: empty, ChatProgressLine: empty, ChatAddFolder: empty,
  ChatApprovalNotice: props => h(ChatApprovalNotice, { ...props, Glyph: empty, useTranslate: ui.useT }),
  ChatQueueBoundary: props => h(ChatQueueBoundary, { ...props, readContext }),
  ChatQueueFooter: props => h(ChatQueueFooter, { ...props, ui }),
  ChatRetry: props => h(ChatRetry, { ...props, ui }),
  DesktopChatSurfaces: props => h(DesktopChatSurfaces, { ...props, bindings, useI18n: ui.useI18n,
    recordDecision: props.approvals?.recordDecision }),
};

function delivery() {
  const turns = [];
  const stops = [];
  const listeners = new Set();
  const ipc = {
    listen({ listener }) { listeners.add(listener); return () => listeners.delete(listener); },
    close: async () => {},
    async open({ input, deliveryId }) {
      const emit = event => {
        for (const listener of listeners) listener({ deliveryId, event });
      };
      const run = { runId: input.parentRunId ?? input.runId, threadId: input.threadId };
      const connection = Promise.withResolvers();
      turns.push({ input, emit, disconnect: () => connection.reject(new Error('Disconnected')),
        text: delta => emit({ type: 'TEXT_MESSAGE_CONTENT', messageId: run.runId, delta }),
        finish: () => { emit({ type: 'RUN_FINISHED', ...run }); connection.resolve(); } });
      emit({ type: 'RUN_STARTED', ...run });
      return connection.promise;
    },
  };
  return { turns, stops, ipc, cancel: async ({ runId }) => { stops.push(runId); } };
}

function browserGlobals() {
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  const keys = ['Element', 'Node', 'HTMLAnchorElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'sessionStorage', 'localStorage', 'getComputedStyle',
    'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'CustomEvent'];
  function restore() {
    for (const key of keys) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
  const kit = createKit({});
  function Panel({ revision, ...props }) {
    for (const key of keys) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: window[key] });
    globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
    globalThis.requestAnimationFrame = callback => setTimeout(callback, 0);
    globalThis.cancelAnimationFrame = clearTimeout;
    window.HTMLElement.prototype.scrollIntoView = () => {};
    return h(KitProvider, { kit }, h(UiKitProvider, { kit: { hooks: { useOverlayContainer } } }, h(ChatPanel, { ...props, key: revision })));
  }
  return { Panel, restore };
}

async function panel(t, overrides = {}) {
  const wire = delivery();
  const history = { list: async () => [{ id: 'First' }, { id: 'Second' }], load: async () => [] };
  const agents = [{ id: writerId, name: 'Writer', installed: true }, { id: editorId, name: 'Editor', installed: true }];
  const { Panel, restore } = browserGlobals();
  const view = await mount(t, Panel, { ui: panelUi, history: { open: false }, inventory: { agents },
    bridge: { ...wire, history, ...overrides }, hidden: false, approvalSlot: null }).finally(() => t.after(restore));
  const draft = text => act(async () => {
    window.dispatchEvent(new CustomEvent('difm:assistant-compose', { detail: text }));
  });
  return { ...wire, ...view, draft };
}

test('sending a draft streams the reply into the active chat', async t => {
  const view = await panel(t);
  await view.draft('Plan a trip');
  await view.click('Send');
  assert.equal(view.turns.length, 1);
  const [turn] = view.turns;
  assert.equal(turn.input.messages[0].content, 'Plan a trip');
  assert.equal(turn.input.threadId, 'First');
  assert.equal(turn.input.forwardedProps.activeViewId, 'notes');
  await act(async () => turn.text('Take the train'));
  assert.match(view.main.textContent, /Take the train/u);
  await act(async () => turn.finish());
});

async function start(view, text = 'Make a list') {
  await view.draft(text);
  await view.click('Send');
  return view.turns.at(-1);
}

test('stop targets the active run and leaves the composer usable', async t => {
  const view = await panel(t);
  const first = await start(view);
  await view.click('Stop run');
  assert.deepEqual(view.stops, [first.input.runId]);
  const next = await start(view, 'A different question');
  assert.notEqual(next.input.runId, first.input.runId);
});

test('a queued draft waits for the reply before starting its own turn', async t => {
  const view = await panel(t);
  const first = await start(view);
  await view.draft('Sort it');
  // The composer queues Send during a live run. Only a waiting message offers Send now.
  assert.ok(view.button('Stop run'));
  await view.click('Send');
  assert.ok(view.button('Send now'));
  assert.match(view.main.textContent, /Sort it/u);
  assert.deepEqual(view.stops, []);
  assert.equal(view.turns.length, 1);
  await act(async () => { first.text('Tea, bread'); first.finish(); });
  assert.deepEqual(view.turns.map(turn => turn.input.messages[0].content), ['Make a list', 'Sort it']);
});

test('retry after a failed reply sends the original request to the same chat', async t => {
  const view = await panel(t);
  const turn = await start(view);
  await act(async () => turn.emit({ type: 'RUN_ERROR', message: 'Service unavailable' }));
  assert.match(view.main.textContent, /Service unavailable/u);
  await view.click('Retry');
  const next = view.turns[1].input;
  assert.equal(next.threadId, turn.input.threadId);
  assert.equal(next.messages[0].content, 'Make a list');
  assert.notEqual(next.runId, turn.input.runId);
});

test('an empty completion releases the composer for a follow-up', async t => {
  const view = await panel(t);
  const turn = await start(view);
  await act(async () => turn.finish());
  assert.equal(view.button('Stop run'), undefined);
  assert.equal(view.turns.length, 1);
  await start(view, 'Try again');
  assert.equal(view.turns[1].input.messages[0].content, 'Try again');
});

test('switching chats during a reply keeps late text out of the second transcript', async t => {
  const view = await panel(t);
  const first = await start(view);
  await view.click('Second');
  await act(async () => { first.text('Original answer'); first.finish(); });
  assert.doesNotMatch(view.main.textContent, /Original answer|Make a list/u);
  const second = await start(view, 'Separate question');
  assert.equal(second.input.threadId, 'Second');
  assert.deepEqual(view.stops, []);
});

test('changing the agent during streaming affects only the next request', async t => {
  const view = await panel(t);
  const first = await start(view);
  await view.click('Choose agent');
  const editor = [...document.querySelectorAll('button')].find(button => button.textContent.startsWith('Editor'));
  assert.ok(editor);
  await act(async () => editor.click());
  await act(async () => { first.text('My list'); first.finish(); });
  const next = await start(view, 'Review it');
  assert.deepEqual([first, next].map(turn => turn.input.forwardedProps.agentId), [writerId, editorId]);
});

test('reloading a running transcript reconnects without resending the prompt', async t => {
  const history = { list: async () => [{ id: 'First' }], load: async () => [
    { id: 'request', role: 'user', content: 'Earlier question' },
    { id: 'reply', role: 'assistant', content: '', runId: 'in-progress', runStatus: 'running', agentId: writerId },
  ] };
  const view = await panel(t, { history });
  assert.equal(view.turns.length, 1);
  const [turn] = view.turns;
  assert.equal(turn.input.parentRunId, 'in-progress');
  assert.deepEqual(turn.input.messages, []);
  await act(async () => { turn.text('Recovered answer'); turn.finish(); });
  assert.match(view.main.textContent, /Recovered answer/u);
});

test('an attached file is uploaded to the current chat and sent by reference', async t => {
  const path = 'LIB:00000000-0000-4000-8000-000000000001';
  const uploads = [];
  const files = { submitFiles: async input => {
    uploads.push(input);
    return [{ name: 'list.txt', path, size: 3, type: 'text/plain' }];
  }, resolve: async () => [] };
  const view = await panel(t, { files });
  const input = view.main.querySelector('input[type=file]');
  Object.defineProperty(input, 'files', { value: [new File(['tea'], 'list.txt')] });
  await act(async () => input.dispatchEvent(new window.Event('change', { bubbles: true })));
  const turn = await start(view, 'Read this');
  assert.equal(uploads[0].conversationId, 'First');
  assert.deepEqual(turn.input.forwardedProps.attachmentRefs, [path]);
});

test('a live approval card sends its decision only to its own conversation', async t => {
  const decisions = [];
  const approvals = { readPending: async () => null, onChanged: () => () => {},
    recordDecision: async input => { decisions.push(input); } };
  const view = await panel(t, { approvals });
  const turn = await start(view);
  const id = crypto.randomUUID();
  const form = { id, title: 'Review list', questions: [{ id: 'selected', type: 'checkbox', label: 'Pick tasks',
    options: [{ label: 'Add tea', value: 'action-0' }], defaultValue: [] }] };
  const value = { type: 'resource', resource: { uri: approvalUriPrefix + id, mimeType: 'text/html;profile=mcp-app',
    text: '<main></main>', _meta: { [approvalFormMeta]: { form, mode: 'batch' } } } };
  await act(async () => turn.emit({ type: 'CUSTOM', name: chatEventNames.extensionPrefix + 'mcp-ui', value }));
  assert.match(view.main.textContent, /Review list/u);
  await view.click('Deny all');
  assert.deepEqual(decisions, [{ conversationId: 'First', answer: { __exchangeId: id, decision: 'cancel' } }]);
});

test('reconnecting after partial text replays the accepted turn without duplicating the prefix', async t => {
  const view = await panel(t);
  const original = await start(view);
  await act(async () => original.text('First part'));
  await act(async () => original.disconnect());
  assert.equal(view.turns.length, 2);
  const replay = view.turns[1];
  assert.equal(replay.input.parentRunId, original.input.runId);
  assert.deepEqual(replay.input.messages, []);
  await act(async () => { replay.text('First part'); replay.text(' and last'); replay.finish(); });
  assert.equal(view.main.textContent.match(/First part/gu)?.length, 1);
  assert.match(view.main.textContent, /First part and last/u);
});

test('a draft queued before switching chats stays with its original conversation', async t => {
  const view = await panel(t);
  const original = await start(view);
  await start(view, 'Keep this question');
  assert.ok(view.button('Send now'));
  await view.click('Second');
  assert.doesNotMatch(view.main.textContent, /Keep this question/u);
  await view.click('First');
  assert.match(view.main.textContent, /Queued message kept from before/u);
  assert.equal(view.main.textContent.match(/Keep this question/gu)?.length, 1);
  await view.click('Discard');
  assert.doesNotMatch(view.main.textContent, /Keep this question/u);
  assert.ok(view.turns.every(turn => turn === original || turn.input.parentRunId === original.input.runId));
});

test('retry after work has already run asks for continuation with the original request', async t => {
  const view = await panel(t);
  const turn = await start(view, 'Prepare an outline');
  await act(async () => turn.emit({ type: 'RUN_ERROR', code: engineFailureAfterStepsCode, message: 'Interrupted' }));
  await view.click('Retry');
  const prompt = view.turns[1].input.messages[0].content;
  assert.match(prompt, /Do not run finished steps again/u);
  assert.match(prompt, /Prepare an outline/u);
});

test('retrying a failed history read restores the saved conversation before sending', async t => {
  let attempts = 0;
  const history = { list: async () => [{ id: 'Saved' }], load: async () => {
    if (++attempts === 1) throw new Error('Offline');
    return [{ role: 'user', content: 'Earlier draft', id: 'old' }];
  } };
  const view = await panel(t, { history });
  assert.equal(view.button('Send'), undefined);
  await view.click('Retry');
  assert.match(view.main.textContent, /Earlier draft/u);
  assert.equal(view.turns.length, 0);
  const turn = await start(view);
  assert.equal(turn.input.threadId, 'Saved');
});

test('an approval link opens the conversation that owns the waiting card', async t => {
  const view = await panel(t);
  const linked = { ...panelUi, usePageHash: () => '/chat?conversation=Second&approval=waiting' };
  await view.render({ ui: linked });
  const turn = await start(view);
  assert.equal(turn.input.threadId, 'Second');
  assert.equal(view.turns.length, 1);
});

test('reloading keeps a queued request for review without automatically sending it', async t => {
  const view = await panel(t);
  await start(view);
  await start(view, 'Save for later');
  assert.ok(view.button('Send now'));
  await view.render({ revision: 1 });
  assert.equal(view.turns.length, 1);
  assert.equal(view.main.textContent.match(/Save for later/gu)?.length, 1);
  await view.click('Send now');
  assert.equal(view.turns[1].input.messages[0].content, 'Save for later');
});

test('the workspace stop request follows the current chat after navigation', async t => {
  const view = await panel(t);
  await start(view);
  await view.click('Second');
  const second = await start(view, 'Outline');
  await act(async () => window.dispatchEvent(new window.Event(stopAnswerEventName)));
  assert.deepEqual(view.stops, [second.input.runId]);
});

test('choosing references saves the selection for the active chat without sending a message', async t => {
  const saved = [];
  const reference = 'LIB:00000000-0000-4000-8000-000000000002';
  const picker = {
    ...ui, find: async () => [{ reference, name: 'Reading list', kind: 'file' }],
    save: async input => { saved.push(input); },
    WorkspaceDialog: ({ children }) => children,
    DialogForm: ({ children, actions, onSubmit }) => h('form', { onSubmit }, children, actions),
  };
  const view = await panel(t, { files: { references: async () => [] } });
  await view.render({ ui: { ...panelUi, ChatReferencePicker: props => h(ChatReferencePicker, { ...props, ui: picker }) } });
  await view.click('Second');
  await view.click('Add context');
  await view.click('Choose chat references');
  await act(async () => view.main.querySelector('fieldset input[type=checkbox]').click());
  await view.click('Save references');
  assert.deepEqual(saved, [{ conversationId: 'Second', references: [reference] }]);
  assert.equal(view.button('Save references'), undefined);
  assert.equal(view.turns.length, 0);
});
