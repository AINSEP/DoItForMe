import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement, useState, type ReactNode } from 'react';
import type { ChatAttachment, ChatMessage, ChatTransport, StartRunInput } from '@jini-ai/chat';
import { ChatQueueBoundary, ChatQueueFooter, ChatRetry, useDesktopChatPane, useSessionChats, type HeldMessage } from '@difm/chat/react';

type Pane = ReturnType<typeof useDesktopChatPane>;
type Upload = { done: (files: ChatAttachment[]) => void; signal?: AbortSignal };
const file = (name: string): ChatAttachment => ({ path: 'library:' + name, name, kind: 'file' });
const ui = { useT: () => (key: string) => key, useI18n: () => ({ t: (key: string) => key, locale: 'en' }) } as never;

type SurfaceProps = { id: string; chat: (id: string) => ReactNode; seen: (messages: readonly HeldMessage[]) => void; redact?: (text: string) => Promise<string> };

/** Like the app: held messages live above the panes, one list per conversation, and the pane is keyed by conversation. */
function Surface({ id, chat, seen, redact }: SurfaceProps) {
  const [lists, setLists] = useState<ReadonlyMap<string, readonly HeldMessage[]>>(() => new Map());
  const messages = lists.get(id) ?? [];
  seen(messages);
  const children = [chat(id), createElement(ChatRetry, { key: 'retry', busy: false, ui }),
    createElement(ChatQueueFooter, { key: 'footer', busy: false, ui })];
  return createElement(ChatQueueBoundary, { key: id, messages, redact, readContext: () => ({}), children,
    update: (apply) => setLists((all) => new Map(all).set(id, apply(all.get(id) ?? []))) });
}

/** Runs are only recorded, and an upload stays open until the test finishes it. */
function fakePorts() {
  const runs: StartRunInput[] = [];
  const uploads: Upload[] = [];
  const transport: ChatTransport = {
    startRun: async (input) => { runs.push(input); return { runId: 'run-' + runs.length }; },
    stopRun: async () => {}, reattachRun: async () => {}, fetchRunStatus: async () => null,
  };
  const uploadAttachments = (_: unknown, options?: { signal?: AbortSignal }) =>
    new Promise<ChatAttachment[]>((done, fail) => {
      uploads.push({ done, signal: options?.signal });
      // Like the real upload, a stopped one rejects with the signal's own abort reason.
      options?.signal?.addEventListener('abort', () => fail(options.signal?.reason), { once: true });
    });
  return { runs, uploads, transport, uploadAttachments };
}

async function closeQueue(root: { unmount: () => void }, dom: JSDOM, globals: string[]) {
  await act(async () => root.unmount());
  for (const key of globals) Reflect.deleteProperty(globalThis, key);
  dom.window.close();
}

async function mountQueue(test: TestContext, { redact }: Pick<SurfaceProps, 'redact'> = {}) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/chat' });
  const globals = { window: dom.window, document: dom.window.document, location: dom.window.location, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const main = dom.window.document.querySelector('main')!;
  let root = createRoot(main);
  const { runs, uploads, transport, uploadAttachments } = fakePorts();
  let pane!: Pane;
  let held: readonly HeldMessage[] = [];
  let transcript: ChatMessage[] | undefined;
  function Chat({ id }: { id: string }) {
    pane = useDesktopChatPane({ transport, conversationId: id, agents: [{ id: 'claude', name: 'Claude', available: true }],
      selection: { agentId: 'claude' }, uploadAttachments, initialMessages: transcript,
      runContext: ({ origin }) => ({ origin }) });
    return null;
  }
  test.after(() => closeQueue({ unmount: () => root.unmount() }, dom, Object.keys(globals)));
  const first = 'queue-' + test.name;
  const show = (id = first) => act(async () => root.render(createElement(Surface,
    { id, redact, chat: (chatId) => createElement(Chat, { key: 'chat', id: chatId }), seen: (messages) => { held = messages; } })));
  await show();
  const run = (work: (current: Pane) => unknown) => act(async () => { await work(pane); });
  const send = async (text: string) => {
    await run((current) => current.composer.typeDraft?.(text));
    await run((current) => current.send());
  };
  const click = (label: string) => act(async () => {
    const button = [...dom.window.document.querySelectorAll('button')].find((found) => found.textContent === label);
    assert.ok(button, label);
    button.click();
  });
  /** A reload or a quit: everything in memory is gone, and only storage is left. */
  const reload = async (loaded?: ChatMessage[]) => {
    await act(async () => root.unmount());
    transcript = loaded;
    held = [];
    root = createRoot(main);
    await show();
  };
  const slots = () => Object.values({ ...dom.window.localStorage }) as string[];
  return { run, send, click, show, reload, slots, first, window: dom.window, runs, uploads, held: () => held, pane: () => pane,
    queued: () => pane.queuedMessages.map(({ text, attachments }) => ({ text, attachments })),
    stop: () => run((current) => current.conversation.cancel()),
    texts: () => pane.queuedMessages.map(({ text }) => text),
    attach: () => run((current) => { void current.addAttachments([new dom.window.File(['x'], 'x.txt')]); }),
    addFolder: (path: string) => run((current) => current.composer.addFolders({ folders: [path] })),
    finishUpload: (name: string) => act(async () => { uploads.shift()!.done([file(name)]); }) };
}

it('keeps a queued message and its attachments after Stop, and Continue queue sends them', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.finishUpload('notes');
  await chat.send('Second');
  await chat.stop();
  assert.deepEqual(chat.queued(), [{ text: 'Second', attachments: [file('notes')] }]);
  assert.equal(chat.runs.length, 1);
  await chat.click('Continue queue');
  assert.deepEqual(chat.runs[1]?.history.at(-1)?.attachments, [file('notes')]);
  assert.equal(chat.pane().queuedMessages.length, 0);
});

it('keeps an unfinished upload through two Stops and adds it once', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.send('Second');
  await chat.stop();
  await chat.stop();
  assert.equal(chat.uploads[0]?.signal?.aborted, false);
  assert.equal(chat.runs.length, 1);
  await chat.finishUpload('late');
  assert.deepEqual(chat.queued(), [{ text: 'Second', attachments: [file('late')] }]);
});

it('aborts the unfinished upload of a queued message that is discarded', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.send('Second');
  await chat.stop();
  await chat.run((current) => current.cancelQueuedMessage({ id: current.queuedMessages[0]!.id }));
  assert.equal(chat.uploads[0]?.signal?.aborted, true);
  assert.equal(chat.pane().queuedMessages.length, 0);
});

it('keeps each conversation queue, with its unfinished upload, when another conversation is shown', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.send('Second');
  await chat.stop();
  await chat.show('other');
  assert.deepEqual(chat.held(), []);
  assert.equal(chat.uploads[0]?.signal?.aborted, false);
  await chat.finishUpload('late');
  await chat.show();
  assert.deepEqual(chat.held().map(({ text, uploading, attachments }) => [text, uploading, attachments]), [['Second', 0, [file('late')]]]);
  await chat.click('Send');
  assert.deepEqual(chat.runs.at(-1)?.history.at(-1)?.attachments, [file('late')]);
  assert.equal(chat.held().length, 0);
});

it('aborts the upload of a carried message that is discarded', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.send('Second');
  await chat.show('other');
  await chat.show();
  assert.equal(chat.held()[0]?.uploading, 1);
  await chat.click('Discard');
  assert.equal(chat.uploads[0]?.signal?.aborted, true);
  assert.equal(chat.held().length, 0);
});

it('keeps a message queued behind a running reply over a switch and back, and sends it once', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.send('Second');
  await chat.show('other');
  await chat.show();
  assert.deepEqual(chat.held().map(({ text }) => text), ['Second']);
  assert.equal(chat.runs.length, 1);
  await chat.click('Send');
  assert.equal(chat.runs.filter((run) => run.history.at(-1)?.content === 'Second').length, 1);
  assert.equal(chat.held().length, 0);
  assert.equal(chat.pane().queuedMessages.length, 0);
});

it('treats a composer upload stopped by a switch as cancelled, not as a failure', async (test) => {
  const chat = await mountQueue(test);
  const warned = test.mock.method(console, 'warn', () => {});
  await chat.attach();
  await chat.show('other');
  assert.equal(chat.uploads[0]?.signal?.aborted, true);
  assert.equal(chat.pane().attachmentError, null);
  assert.equal(warned.mock.callCount(), 0);
});

/** 'First' is answering and 'Second' waits behind it. */
async function mountWaiting(test: TestContext, options?: Parameters<typeof mountQueue>[1]) {
  const chat = await mountQueue(test, options);
  await chat.send('First');
  await chat.send('Second');
  return chat;
}

it('brings a queued message back after a reload, in its own chat only, and leaves sending to the person', async (test) => {
  const chat = await mountWaiting(test);
  await chat.reload();
  assert.deepEqual(chat.texts(), ['Second']);
  assert.equal(chat.pane().queuedMessages[0]?.restored, true);
  assert.equal(chat.pane().continueQueue, undefined);
  assert.equal(chat.runs.length, 1);
  await chat.show('other');
  assert.deepEqual([chat.texts(), chat.held()], [[], []]);
  await chat.show();
  assert.deepEqual([chat.texts(), chat.held()], [['Second'], []]);
  assert.equal(chat.runs.length, 1);
});

it('sends a restored message once when asked, not marked as typed, and drops the stored slot', async (test) => {
  const chat = await mountWaiting(test);
  await chat.reload();
  await chat.run((current) => current.sendQueuedMessageNow({ id: current.queuedMessages[0]!.id }));
  assert.equal(chat.runs.length, 2);
  assert.equal(chat.runs[1]?.history.at(-1)?.content, 'Second');
  assert.equal((chat.runs[1]?.context as { origin?: string }).origin, 'programmatic');
  assert.deepEqual(chat.slots(), []);
  await chat.reload();
  assert.deepEqual(chat.texts(), []);
});

it('does not offer again a restored message the transcript already holds', async (test) => {
  const chat = await mountWaiting(test);
  const { id } = chat.pane().queuedMessages[0]!;
  await chat.reload([{ id, role: 'user', content: 'Second', createdAt: 1 }]);
  assert.deepEqual(chat.texts(), []);
  assert.deepEqual(chat.slots(), []);
});

it('says which files a restored message lost', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.finishUpload('notes');
  await chat.send('Second');
  await chat.reload();
  assert.deepEqual(chat.pane().queuedMessages.map(({ attachments, needsReattach }) => [attachments, needsReattach]), [[[], ['notes']]]);
});

it('stores the redacted text and file names, never the secret', async (test) => {
  const token = 'ghp_' + 'a1B2'.repeat(9);
  const chat = await mountQueue(test, { redact: async (text) => text.replaceAll('hunter-two', '[removed]') });
  await chat.send('First');
  await chat.attach();
  await chat.finishUpload(token + '.txt');
  await chat.send('My word is hunter-two and ' + token);
  const stored = chat.slots().join();
  assert.match(stored, /My word is \[removed\]/);
  assert.doesNotMatch(stored, /hunter-two/);
  assert.equal(stored.includes(token), false);
});

it('drops the stored slot when a queued message is removed or sent by the queue', async (test) => {
  const chat = await mountWaiting(test);
  await chat.run((current) => current.cancelQueuedMessage({ id: current.queuedMessages[0]!.id }));
  assert.deepEqual(chat.slots(), []);
  await chat.send('Third');
  assert.equal(chat.slots().length, 1);
  await chat.stop();
  await chat.click('Continue queue');
  assert.deepEqual(chat.slots(), []);
});

for (const action of ['Send', 'Discard']) {
  it('shows a carried message once, and ' + action + ' drops its stored slot', async (test) => {
    const chat = await mountWaiting(test);
    await chat.show('other');
    await chat.show();
    assert.deepEqual([chat.held().map(({ text }) => text), chat.texts()], [['Second'], []]);
    await chat.click(action);
    assert.deepEqual([chat.held(), chat.texts(), chat.slots()], [[], [], []]);
    await chat.reload();
    assert.deepEqual(chat.texts(), []);
  });
}

it('drops the stored slot of a chat that is deleted', async (test) => {
  const chat = await mountWaiting(test);
  let chats = [{ id: chat.first, title: null, messageCount: 0 }];
  let changed = () => {};
  const history = { list: async () => chats, start: async () => ({ id: 'new', title: null, messageCount: 0 }),
    load: async () => [], changeTitle: async () => {},
    onChanged: ({ listener }: { listener: () => void }) => { changed = listener; return () => {}; } };
  function Session() { useSessionChats({ history: history as never }); return null; }
  Object.assign(globalThis, { sessionStorage: chat.window.sessionStorage });
  test.after(() => { Reflect.deleteProperty(globalThis, 'sessionStorage'); });
  const { createRoot } = await import('react-dom/client');
  const other = createRoot(chat.window.document.createElement('div'));
  await act(async () => other.render(createElement(Session)));
  assert.equal(chat.slots().length, 1);
  chats = [];
  await act(async () => changed());
  assert.deepEqual(chat.slots(), []);
  await act(async () => other.unmount());
});

it('a message queued while a reply is running keeps its folders, whichever way it is sent later', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.addFolder('Harbor festival/Maps');
  await chat.send('Second');
  assert.deepEqual(chat.pane().queuedMessages.map(({ folders }) => folders), [['Harbor festival/Maps']]);
  await chat.stop();
  await chat.click('Continue queue');
  assert.deepEqual(chat.runs[1]?.folders, ['Harbor festival/Maps']);
});

it('keeps the folders of a queued message over a switch to another conversation', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.addFolder('Harbor festival/Maps');
  await chat.send('Second');
  await chat.show('other');
  await chat.show();
  await chat.click('Send');
  assert.deepEqual(chat.runs.at(-1)?.folders, ['Harbor festival/Maps']);
});

// Jini never restores a stored queue's access to files or folders; it says which to add again.
it('names the folder to add again when a queued message is brought back after a reload', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.addFolder('Harbor festival/Maps');
  await chat.send('Second');
  await chat.reload();
  assert.deepEqual(chat.pane().queuedMessages.map(({ needsReattach }) => needsReattach), [['Maps']]);
});
