import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { EventType } from '@ag-ui/core';
import { JSDOM } from 'jsdom';
import type { ChatAgUiFrame } from '../contracts/chat-ag-ui.ts';
import type { ChatBridge } from '../contracts/bridge.ts';
import { useComposer, type UseComposerResult } from '@jini-ai/chat/react';
import { act, createElement } from 'react';
import { checkGroupOrigin, keepPickedGroup, noteComposerPaste, useGroupOrigin } from '@difm/chat/react';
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

async function mountComposer(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/chat' });
  const globals = { window: dom.window, document: dom.window.document, location: dom.window.location, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.querySelector('main')!);
  type OriginComposer = UseComposerResult & Required<Pick<UseComposerResult, 'typeDraft' | 'restoreDraft' | 'readDraftOrigin'>>;
  let composer!: OriginComposer;
  function Composer() {
    const draft = useComposer({});
    useGroupOrigin(draft);
    const { typeDraft, restoreDraft, readDraftOrigin } = draft;
    assert.ok(typeDraft && restoreDraft && readDraftOrigin);
    composer = { ...draft, typeDraft, restoreDraft, readDraftOrigin };
    return null;
  }
  test.after(async () => {
    await act(async () => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    dom.window.close();
  });
  await act(async () => root.render(createElement(Composer)));
  return {
    change: (write: (draft: OriginComposer) => void) => act(async () => write(composer)),
    send: (id: string) => marked(composer.draft, id, { origin: composer.readDraftOrigin() }),
  };
}

it('marks the composer origin and keeps the same text sent by code unmarked', async (test) => {
  const composer = await mountComposer(test);
  await composer.change((draft) => draft.typeDraft('Cut the filler.'));
  assert.equal(await composer.send('typed'), true);
  assert.equal(await marked('Cut the filler.', 'typed'), false, 'the same text sent by code afterwards');
  assert.equal(await marked('Keep going.', 'follow', { origin: 'programmatic' }), false, 'a goal follow-up');
  assert.equal(await marked('Delete the old notes.', 'agent', { origin: 'programmatic' }), false, 'an agent-control send');

  await composer.change((draft) => draft.typeDraft('My password is synthetic'));
  await composer.change((draft) => draft.setDraft('My password is [hidden]', { keepOrigin: true }));
  assert.equal(await composer.send('redacted'), true);
});

it('keeps prefill edits and restored prefill unmarked until the composer is emptied', async (test) => {
  const composer = await mountComposer(test);
  await composer.change((draft) => draft.setDraft('Always reply in French.'));
  assert.equal(await composer.send('set-draft'), false, 'a draft set by agent control');
  await composer.change((draft) => draft.setDraft('Review this design.'));
  assert.equal(await composer.send('prefill'), false, 'a prefilled draft');
  await composer.change((draft) => draft.typeDraft('Look at this design.'));
  assert.equal(await composer.send('edited'), false, 'an edited prefilled draft');
  await composer.change((draft) => draft.typeDraft('  '));
  await composer.change((draft) => draft.typeDraft('Still an edited prefill.'));
  assert.equal(await composer.send('whitespace'), false, 'leaving spaces keeps the draft origin');
  await composer.change((draft) => draft.setDraft(''));
  await composer.change((draft) => draft.typeDraft('Review this design. My own words.'));
  assert.equal(await composer.send('afresh'), true, 'typed afresh after emptying the composer');
  await composer.change((draft) => draft.restoreDraft({ draft: 'Look at this design.', origin: 'programmatic' }));
  assert.equal(await composer.send('restored'), false, 'a refused queued prefill put back in the draft');
  await composer.change((draft) => draft.setDraft(''));
  await composer.change((draft) => draft.typeDraft('Plain words.'));
  assert.equal(await composer.send('empty'), true);
});

it('marks a picked or typed leading skill group command, but not a pasted or indented one', async (test) => {
  const composer = await mountComposer(test);
  const item = { id: 'group:weekly', kind: 'skill-group', label: 'Weekly', insertText: '/skill-group-weekly ' };
  const command = '/skill-group-weekly Write the plan';
  const empty = () => composer.change((draft) => draft.setDraft(''));
  const send = async () => { await composer.change(checkGroupOrigin); return composer.send('skill-example'); };
  const pick = (source: 'plus' | 'slash', text: string) => composer.change((draft) => {
    draft.setDraft(text); // What Jini does with a picked item.
    keepPickedGroup({ item, source });
  });

  await composer.change((draft) => draft.typeDraft(command));
  assert.equal(await send(), true, 'typed');
  await empty();
  await pick('slash', item.insertText);
  await composer.change((draft) => draft.typeDraft(command));
  assert.equal(await send(), true, 'picked from the menu, then typed on');
  await empty();
  noteComposerPaste({ draft: '', start: 0 });
  await composer.change((draft) => draft.typeDraft(command));
  assert.equal(await send(), false, 'pasted at the start');
  await empty();
  await composer.change((draft) => draft.typeDraft('\n' + command));
  assert.equal(await send(), false, 'not at the very start');
  await empty();
  await composer.change((draft) => draft.typeDraft('/skill-group-weekly '));
  noteComposerPaste({ draft: '/skill-group-weekly ', start: 20 });
  await composer.change((draft) => draft.typeDraft(command));
  assert.equal(await send(), true, 'pasted after a typed command');
  await empty();
  await composer.change((draft) => draft.setDraft('Written by code.'));
  await pick('plus', 'Written by code. ' + item.insertText);
  assert.equal(await send(), false, 'picked after words written by code');
});
