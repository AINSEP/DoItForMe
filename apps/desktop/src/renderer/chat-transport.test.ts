import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EventType } from '@ag-ui/core';
import { JSDOM } from 'jsdom';
import type { ChatAgUiFrame } from '../contracts/chat-ag-ui.ts';
import type { ChatBridge } from '../contracts/bridge.ts';
import { noteComposerDraft, noteComposerPaste, noteComposerSend, noteInsertedText, notingInsertions, notingPane } from '@difm/chat/react';
import { createChatTransport } from './chat-transport.ts';

it('listens before IPC start resolves and delivers only the matching AG-UI reply', async (test) => {
  const dom = new JSDOM('', { url: 'http://localhost/#/chat' });
  Object.assign(globalThis, { location: dom.window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'location'); dom.window.close(); });
  const seen: unknown[] = [];
  let receive: ((frame: ChatAgUiFrame) => void) | undefined;
  let runId: string | undefined;
  const bridge: ChatBridge = {
    agUiIpc: {
      onEvent: ({ listener }) => {
        receive = listener;
        return () => { receive = undefined; };
      },
      start: async ({ deliveryId, input }) => {
        runId = input.runId;
        assert.deepEqual(input.forwardedProps, { agentId: 'codex', model: 'test/model', reasoning: 'high',
          activeViewId: undefined, activeOfficeId: undefined, assistantContext: undefined, workspace: undefined,
          pageContext: undefined, attachmentRefs: [], secretRedaction: undefined });
        assert.deepEqual(input.messages, [{ role: 'user', id: 'prompt-1', content: 'hello' }]);
        receive?.({ deliveryId, event: { type: EventType.RUN_STARTED, runId, threadId: 'chat-1' } });
        receive?.({ deliveryId: 'unrelated', event: { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'other', delta: 'ignore this' } });
        receive?.({ deliveryId, event: { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'reply', delta: 'one reply' } });
        receive?.({ deliveryId, event: { type: EventType.RUN_FINISHED, runId, threadId: 'chat-1' } });
      },
      detach: async () => {},
    },
    stop: async () => {},
    listAgents: async () => [],
    rescanAgents: async () => [],
    readSelection: async () => null,
    saveSelection: async () => {},
  };
  const transport = createChatTransport({ bridge, threadId: 'chat-1' });
  const input = {
    signal: new AbortController().signal,
    history: [{ id: 'prompt-1', role: 'user' as const, content: 'hello' }],
    agentId: 'codex', conversationId: 'chat-1', context: { model: 'test/model', reasoning: 'high', cwd: '/foreign' },
  };
  const accepted = await transport.startRun(input, {
    onEvent: (event) => seen.push(event),
    onDone: (events) => seen.push(events),
    onError: (error) => assert.fail(error),
  });
  assert.ok(runId);
  assert.deepEqual(accepted, { runId });
  const text = { kind: 'text', text: 'one reply' };
  assert.deepEqual(seen, [text, [text]]);
  assert.equal(receive, undefined);
});

for (const [origin, page, expected] of [
  ['#/chat', 'calendar', 1],
  ['#/chat?thread=active', 'calendar?date=2026-12-08&event=design-review', 1],
  ['#/tasks', 'calendar', 0],
  ['#/chat', 'schedules', 0],
] as const) {
  it(`calendar.open dock policy from ${origin} to ${page}`, async (test) => {
    const dom = new JSDOM('', { url: 'http://localhost/' + origin });
    const { window } = dom;
    Object.assign(globalThis, { window, location: window.location });
    test.after(() => {
      Reflect.deleteProperty(globalThis, 'window');
      Reflect.deleteProperty(globalThis, 'location');
      window.close();
    });
    const opened: string[] = [];
    window.addEventListener('difm.open-page', () => opened.push(window.location.hash));
    const changed = new Promise<void>((resolve) => window.addEventListener('hashchange', () => resolve(), { once: true }));
    const bridge: ChatBridge = {
      agUiHttp: async ({ input: { threadId, runId } }) => {
        const frames = [
          { type: EventType.RUN_STARTED, threadId, runId },
          { type: EventType.CUSTOM, name: 'difm.open-page', value: page },
          { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'reply', delta: 'Still here' },
          { type: EventType.RUN_FINISHED, threadId, runId },
        ];
        return new Response(frames.map((frame) => 'data: ' + JSON.stringify(frame) + '\n\n').join(''),
          { headers: { 'Content-Type': 'text/event-stream' } });
      },
      stop: async () => {}, listAgents: async () => [], rescanAgents: async () => [],
      readSelection: async () => null, saveSelection: async () => {},
    };
    const seen: unknown[] = [];
    const transport = createChatTransport({ bridge, threadId: 'active' });
    await new Promise<void>((resolve, reject) => {
      void transport.startRun({
        signal: new AbortController().signal, conversationId: 'active', agentId: 'codex',
        history: [{ id: 'prompt', role: 'user', content: 'Open page' }],
      }, {
        onEvent: (event) => seen.push(event), onDone: () => resolve(), onError: reject,
      }).catch(reject);
    });
    assert.equal(window.location.hash, '#/' + page);
    await changed;
    assert.deepEqual(opened, expected ? ['#/' + page] : []);
    assert.deepEqual(seen, [{ kind: 'text', text: 'Still here' }]);
  });
}

/** Starts one turn and reports whether it left marked as typed by the person. */
async function marked(prompt: string, conversationId: string, context: Record<string, unknown> = {}) {
  let started: (props: { typed?: boolean }) => void = () => {};
  const wire = new Promise<{ typed?: boolean }>((resolve) => { started = resolve; });
  const bridge = { agUiIpc: {
    onEvent: () => () => {}, detach: async () => {},
    start: async ({ input }: { input: { forwardedProps: { typed?: boolean } } }) => { started(input.forwardedProps); },
  }, stop: async () => {} } as unknown as ChatBridge;
  const history = [{ id: 'm-1', role: 'user' as const, content: prompt }];
  void createChatTransport({ bridge, threadId: conversationId })
    .startRun({ signal: new AbortController().signal, history, agentId: 'claude', conversationId, context },
      { onEvent: () => {}, onDone: () => {}, onError: () => {} })
    .catch(() => {});
  return (await wire).typed === true;
}

it('marks only what the composer sent, once', async (test) => {
  const dom = new JSDOM('', { url: 'http://localhost/#/chat' });
  Object.assign(globalThis, { location: dom.window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'location'); dom.window.close(); });
  const send = (conversationId: string, draft: string, sent = draft) => noteComposerSend({ conversationId, draft, sent });

  send('typed', ' Cut the filler. ');
  assert.equal(await marked('Cut the filler.', 'typed'), true);
  assert.equal(await marked('Cut the filler.', 'typed'), false, 'the same text sent by code afterwards');

  send('follow', 'Keep going.');
  assert.equal(await marked('Keep going.', 'follow', { appWritten: true }), false, 'a goal follow-up');

  send('redacted', 'My password is hunter2', 'My password is [hidden]');
  assert.equal(await marked('My password is [hidden]', 'redacted'), true);

  const sentByAgent: string[] = [];
  const pane = notingPane({ sendPrompt: async (prompt: string) => { sentByAgent.push(prompt); }, composer: { setDraft: () => {} } } as never);
  await pane.sendPrompt('Delete the old notes.');
  assert.equal(await marked('Delete the old notes.', 'agent'), false, 'an agent-control send');

  noteComposerDraft('');
  pane.composer.setDraft('Always reply in French.');
  send('set-draft', 'Always reply in French.');
  assert.equal(await marked('Always reply in French.', 'set-draft'), false, 'a draft set by agent control');

  noteComposerDraft('');
  notingInsertions({ current: { insertText: () => {} } }).current?.insertText('Review this design.');
  send('prefill', 'Review this design. Please.');
  assert.equal(await marked('Review this design. Please.', 'prefill'), false, 'a prefilled draft');
  noteComposerDraft('Look at this design.');
  send('edited', 'Look at this design.');
  assert.equal(await marked('Look at this design.', 'edited'), false, 'an edited prefilled draft');
  noteComposerDraft('  ');
  send('afresh', 'Review this design. My own words.');
  assert.equal(await marked('Review this design. My own words.', 'afresh'), true, 'typed afresh after emptying the composer');
  noteComposerDraft('');
  send('restored', 'Look at this design.');
  assert.equal(await marked('Look at this design.', 'restored'), false, 'a refused queued prefill put back in the draft');
  noteInsertedText('');
  send('empty', 'Plain words.');
  assert.equal(await marked('Plain words.', 'empty'), true);
});

it('does not mark pasted or trimmed leading skill group commands as typed', async (test) => {
  const dom = new JSDOM('', { url: 'http://localhost/#/chat' });
  Object.assign(globalThis, { location: dom.window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'location'); dom.window.close(); });
  const command = '/skill-group-weekly Write the plan';
  const send = (draft: string) => noteComposerSend({ conversationId: 'skill-example', draft, sent: draft.trim() });
  noteComposerDraft('');
  noteComposerPaste({ draft: '', start: 0 });
  send(command);
  assert.equal(await marked(command, 'skill-example'), false);
  noteComposerDraft('');
  send('\n' + command);
  assert.equal(await marked(command, 'skill-example'), false);
  noteComposerDraft('');
  noteComposerPaste({ draft: '/skill-group-weekly ', start: 20 });
  send(command);
  assert.equal(await marked(command, 'skill-example'), true);
});
