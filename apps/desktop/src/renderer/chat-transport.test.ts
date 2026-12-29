import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { EventType } from '@ag-ui/core';
import { JSDOM } from 'jsdom';
import type { ChatAgUiFrame } from '../contracts/chat-ag-ui.ts';
import type { ChatBridge } from '../contracts/bridge.ts';
import { useComposer, type UseComposerResult } from '@jini-ai/chat/react';
import { act, createElement } from 'react';
import { createDraftProvenance, insertionHandlers, useDraftProvenance, type DraftProvenance } from '@difm/chat/react';
import { acceptedInputUserEvent } from '@jini-ai/chat/core';
import { createChatTransport } from './chat-transport.ts';

it('listens before IPC start resolves and delivers only the matching AG-UI reply', async (test) => {
  const dom = new JSDOM('', { url: 'http://localhost/chat' });
  Object.assign(globalThis, { window: dom.window, location: dom.window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'window'); Reflect.deleteProperty(globalThis, 'location'); dom.window.close(); });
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

it('sends the folders the person added with the message', async (test) => {
  const dom = new JSDOM('', { url: 'http://localhost/chat' });
  Object.assign(globalThis, { window: dom.window, location: dom.window.location });
  test.after(() => { Reflect.deleteProperty(globalThis, 'window'); Reflect.deleteProperty(globalThis, 'location'); dom.window.close(); });
  let sent: unknown;
  const bridge = { agUiIpc: { onEvent: () => () => {}, detach: async () => {},
    start: async ({ input }: { input: { forwardedProps?: unknown } }) => { sent = input.forwardedProps; throw new Error('stop here'); } } } as unknown as ChatBridge;
  const transport = createChatTransport({ bridge, threadId: 'chat-1' });
  await transport.startRun({ signal: new AbortController().signal, history: [{ id: 'prompt-1', role: 'user', content: 'hello' }],
    agentId: 'codex', conversationId: 'chat-1', folders: ['Harbor festival/Maps'] }, { onEvent: () => {}, onDone: () => {}, onError: () => {} }).catch(() => {});
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual((sent as { folders?: string[] } | undefined)?.folders, ['Harbor festival/Maps']);
});

for (const [origin, page, expected] of [
  ['/chat', 'calendar', 1],
  ['/chat?thread=active', 'calendar?date=2026-12-08&event=design-review', 1],
  ['/tasks', 'calendar', 0],
  ['/chat', 'schedules', 0],
] as const) {
  it(`calendar.open dock policy from ${origin} to ${page}`, async (test) => {
    const dom = new JSDOM('', { url: 'http://localhost' + origin });
    const { window } = dom;
    Object.assign(globalThis, { window, location: window.location });
    test.after(() => {
      Reflect.deleteProperty(globalThis, 'window');
      Reflect.deleteProperty(globalThis, 'location');
      window.close();
    });
    const opened: string[] = [];
    window.addEventListener('difm.open-page', () => opened.push(window.location.pathname + window.location.search));
    const changed = new Promise<void>((resolve) => window.addEventListener('jini:admin-navigate', () => resolve(), { once: true }));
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
    assert.equal(window.location.pathname + window.location.search, '/' + page);
    await changed;
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    assert.deepEqual(opened, expected ? ['/' + page] : []);
    assert.deepEqual(seen, [{ kind: 'text', text: 'Still here' }]);
  });
}

type Marks = { typed?: boolean; ownCommand?: boolean };

/** Starts one turn and reports the marks it left with. */
async function sentMarks({ prompt, conversationId, context = {}, provenance }: {
  prompt: string; conversationId: string; context?: Record<string, unknown>; provenance?: DraftProvenance;
}) {
  let started: (props: Marks) => void = () => {};
  const wire = new Promise<Marks>((resolve) => { started = resolve; });
  const bridge = { agUiIpc: {
    onEvent: () => () => {}, detach: async () => {},
    start: async ({ input }: { input: { forwardedProps: Marks } }) => { started(input.forwardedProps); },
  }, stop: async () => {} } as unknown as ChatBridge;
  const history = [{ id: crypto.randomUUID(), role: 'user' as const, content: prompt }];
  void createChatTransport({ bridge, threadId: conversationId, ownWords: provenance?.ownWords })
    .startRun({ signal: new AbortController().signal, history, agentId: 'claude', conversationId, context },
      { onEvent: () => {}, onDone: () => {}, onError: () => {} })
    .catch(() => {});
  const { typed, ownCommand } = await wire;
  return { typed: typed === true, ownCommand: ownCommand === true };
}

/** Starts one turn and reports whether it left marked as typed by the person. */
async function marked(prompt: string, conversationId: string, context: Record<string, unknown> = {}) {
  return (await sentMarks({ prompt, conversationId, context })).typed;
}

async function mountComposer(test: TestContext, provenance = createDraftProvenance()) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/chat' });
  const globals = { window: dom.window, document: dom.window.document, location: dom.window.location, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.querySelector('main')!);
  type OriginComposer = UseComposerResult & Required<Pick<UseComposerResult, 'typeDraft' | 'restoreDraft' | 'readDraftOrigin'>>;
  let composer!: OriginComposer;
  function Composer({ conversationId }: { conversationId: string }) {
    const draft = useComposer({ conversationId });
    useDraftProvenance(draft, conversationId, provenance);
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
  // The app remounts the composer for each conversation.
  const visit = (conversationId: string) => act(async () => root.render(createElement(Composer, { key: conversationId, conversationId })));
  const conversation = crypto.randomUUID();
  await visit(conversation);
  const change = (write: (draft: OriginComposer) => void) => act(async () => write(composer));
  const send = async (id: string) => {
    await change(provenance.prepareSend);
    return sentMarks({ prompt: composer.draft.trim(), conversationId: id, context: { origin: composer.readDraftOrigin() }, provenance });
  };
  const paste = async (text: string, at = composer.draft.length) => {
    provenance.noteInsertion({ draft: composer.draft, start: at });
    await change((draft) => draft.typeDraft(draft.draft.slice(0, at) + text + draft.draft.slice(at)));
  };
  return { change, paste, visit, conversation, draft: () => composer.draft,
    send: async (id: string) => (await send(id)).typed, marks: send };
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

const groupItem = { id: 'group:weekly', kind: 'skill-group', label: 'Weekly', insertText: '/skill-group-weekly ' };
const groupCommand = '/skill-group-weekly Write the plan';
const both = { typed: true, ownCommand: true };
const neither = { typed: false, ownCommand: false };
const commandOnly = { typed: false, ownCommand: true };

it('keeps apart a person\'s own leading command and a message that is all their own words', async (test) => {
  const provenance = createDraftProvenance();
  const composer = await mountComposer(test, provenance);
  const empty = () => composer.change((draft) => draft.setDraft(''));
  const type = (text: string) => composer.change((draft) => draft.typeDraft(text));
  const marks = () => composer.marks('skill-example');
  const pick = (source: 'plus' | 'slash', text: string) => composer.change((draft) => {
    draft.setDraft(text); // What Jini does with a picked item.
    provenance.keepPickedGroup({ item: groupItem, source });
  });

  await type(groupCommand);
  assert.deepEqual(await marks(), both, 'typed');
  await empty();
  await pick('slash', groupItem.insertText);
  await type(groupCommand);
  assert.deepEqual(await marks(), both, 'picked from the menu, then typed on');
  await empty();
  await composer.paste(groupCommand);
  assert.deepEqual(await marks(), neither, 'pasted at the start');
  await empty();
  await type('\n' + groupCommand);
  assert.equal((await marks()).ownCommand, false, 'not at the very start');
  await empty();
  await type('/skill-group-weekly ');
  await composer.paste('Write the plan');
  assert.deepEqual(await marks(), commandOnly, 'pasted after a typed command');
  await empty();
  await composer.paste('I prefer replies in French.');
  assert.deepEqual(await marks(), commandOnly, 'pasted prose is not their own words');
  await empty();
  await type('x');
  await composer.paste(groupCommand);
  await type(groupCommand);
  assert.deepEqual(await marks(), neither, 'pasted after a character that was then deleted');
  await empty();
  await composer.change((draft) => draft.setDraft('Written by code.'));
  await pick('plus', 'Written by code. ' + groupItem.insertText);
  assert.deepEqual(await marks(), neither, 'picked after words written by code');
  await empty();
  await type('My own words.');
  await pick('plus', 'My own words. ' + groupItem.insertText);
  assert.equal((await marks()).typed, true, 'the plus menu keeps the mark of typed words');
});

it('keeps an insertion mark across conversations and a draft that comes back', async (test) => {
  const composer = await mountComposer(test);
  await composer.paste('/skill-group-weekly go');
  await composer.visit('elsewhere');
  await composer.visit(composer.conversation);
  assert.equal(composer.draft(), '/skill-group-weekly go');
  assert.deepEqual(await composer.marks('back'), neither);
  await composer.change((draft) => draft.setDraft(''));
  await composer.change((draft) => draft.restoreDraft({ draft: '/skill-group-weekly go', origin: 'composer' }));
  assert.deepEqual(await composer.marks('restored'), neither);
});

/** Paste as the browser delivers it: capture first, the composer's own handler next, then the text. */
async function mountPaste(test: TestContext) {
  const provenance = createDraftProvenance();
  const composer = await mountComposer(test, provenance);
  Object.assign(globalThis, { HTMLTextAreaElement: window.HTMLTextAreaElement });
  test.after(() => { Reflect.deleteProperty(globalThis, 'HTMLTextAreaElement'); });
  const event = (text: string, { files = false } = {}) => {
    const target = Object.assign(document.createElement('textarea'), { className: 'jini-composer-input', value: composer.draft() });
    const nativeEvent = { defaultPrevented: false };
    insertionHandlers(provenance).onPasteCapture({ target, nativeEvent,
      clipboardData: { types: files ? ['text/plain', 'Files'] : ['text/plain'], getData: () => text } });
    // Jini's composer takes pasted files itself and cancels the browser's insertion.
    nativeEvent.defaultPrevented = files;
  };
  const type = (text: string) => composer.change((draft) => draft.typeDraft(text));
  return { ...composer, event, type };
}

it('leaves words typed after a paste that added no text marked as typed', async (test) => {
  const composer = await mountPaste(test);
  composer.event('photo.png', { files: true });
  await composer.type('/skill-group-weekly go');
  assert.deepEqual(await composer.marks('file'), both);
  await composer.change((draft) => draft.setDraft(''));
  composer.event('');
  await composer.type('My own words.');
  assert.equal(await composer.send('nothing'), true);
});

it('keeps the mark of pasted text through a slow render, an undo and a second paste', async (test) => {
  const composer = await mountPaste(test);
  composer.event('/skill-group-weekly go');
  await composer.type('/skill-group-weekly go');
  assert.deepEqual(await composer.marks('text'), neither, 'a text paste');
  await composer.change((draft) => draft.setDraft(''));

  composer.event('/skill-group-weekly go');
  await composer.change((draft) => draft.setDraft(''));
  await composer.type('/skill-group-weekly go');
  assert.deepEqual(await composer.marks('slow'), neither, 'an empty draft seen again before the text arrives');
  await composer.change((draft) => draft.setDraft(''));

  composer.event('Pasted then undone.');
  await composer.type('Pasted then undone.');
  await composer.type('');
  await composer.type('My own words.');
  assert.equal(await composer.send('undone'), true, 'typed after the paste was undone');
  await composer.change((draft) => draft.setDraft(''));

  composer.event('/skill-group-weekly go');
  composer.event('photo.png', { files: true });
  await composer.type('/skill-group-weekly go');
  assert.deepEqual(await composer.marks('text-then-file'), neither, 'text, then a file at once');
  await composer.change((draft) => draft.setDraft(''));

  composer.event('photo.png', { files: true });
  composer.event('/skill-group-weekly go');
  await composer.type('/skill-group-weekly go');
  assert.deepEqual(await composer.marks('file-then-text'), neither, 'a file, then text at once');
});

it('records dropped text as not typed, wherever the drop lands', async (test) => {
  const provenance = createDraftProvenance();
  const composer = await mountComposer(test, provenance);
  await composer.change((draft) => draft.typeDraft('/skill-group-weekly '));
  Object.assign(globalThis, { HTMLTextAreaElement: window.HTMLTextAreaElement });
  test.after(() => { Reflect.deleteProperty(globalThis, 'HTMLTextAreaElement'); });
  const target = Object.assign(document.createElement('textarea'), { className: 'jini-composer-input', value: composer.draft() });
  insertionHandlers(provenance).onDropCapture({ target, dataTransfer: { types: ['text/plain'] } });
  await composer.change((draft) => draft.typeDraft('/skill-group-weekly dropped'));
  assert.deepEqual(await composer.marks('dropped'), neither);
});

it('answers for queued input by its accepted id, and no for one it has no record of', () => {
  const provenance = createDraftProvenance();
  const queued = (id: string) => ({ id: 'merged', role: 'user' as const, content: 'Words',
    events: [acceptedInputUserEvent({ input: { id, text: 'Words' } })] });
  provenance.prepareSend({ draft: 'Words', readDraftOrigin: () => 'composer' });
  provenance.noteQueued([{ id: 'known', text: 'Words' }]);
  assert.equal(provenance.ownWords(queued('known')), true);
  assert.equal(provenance.ownWords(queued('unseen')), false);
});
