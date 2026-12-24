import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement, useState, type ReactNode } from 'react';
import type { ChatAttachment, ChatTransport, StartRunInput } from '@jini-ai/chat';
import { ChatQueueBoundary, ChatQueueFooter, ChatRetry, useDesktopChatPane, type HeldMessage } from '@difm/chat/react';

type Pane = ReturnType<typeof useDesktopChatPane>;
type Upload = { done: (files: ChatAttachment[]) => void; signal?: AbortSignal };
const file = (name: string): ChatAttachment => ({ path: 'library:' + name, name, kind: 'file' });
const ui = { useT: () => (key: string) => key, useI18n: () => ({ t: (key: string) => key, locale: 'en' }) } as never;

type SurfaceProps = { id: string; chat: (id: string) => ReactNode; seen: (messages: readonly HeldMessage[]) => void };

/** Like the app: held messages live above the panes, one list per conversation, and the pane is keyed by conversation. */
function Surface({ id, chat, seen }: SurfaceProps) {
  const [lists, setLists] = useState<ReadonlyMap<string, readonly HeldMessage[]>>(() => new Map());
  const messages = lists.get(id) ?? [];
  seen(messages);
  const children = [chat(id), createElement(ChatRetry, { key: 'retry', busy: false, ui }),
    createElement(ChatQueueFooter, { key: 'footer', busy: false, ui })];
  return createElement(ChatQueueBoundary, { key: id, messages, readContext: () => ({}), children,
    update: (apply) => setLists((all) => new Map(all).set(id, apply(all.get(id) ?? []))) });
}

async function mountQueue(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/chat' });
  const globals = { window: dom.window, document: dom.window.document, location: dom.window.location, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.querySelector('main')!);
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
  let pane!: Pane;
  let held: readonly HeldMessage[] = [];
  function Chat({ id }: { id: string }) {
    pane = useDesktopChatPane({ transport, conversationId: id, agents: [{ id: 'claude', name: 'Claude', available: true }],
      selection: { agentId: 'claude' }, uploadAttachments });
    return null;
  }
  test.after(async () => {
    await act(async () => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    dom.window.close();
  });
  const first = 'queue-' + test.name;
  const show = (id = first) => act(async () => root.render(createElement(Surface,
    { id, chat: (chatId) => createElement(Chat, { key: 'chat', id: chatId }), seen: (messages) => { held = messages; } })));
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
  return { run, send, click, show, runs, uploads, held: () => held, pane: () => pane,
    queued: () => pane.queuedMessages.map(({ text, attachments }) => ({ text, attachments })),
    stop: () => run((current) => current.conversation.cancel()),
    attach: () => run((current) => { void current.addAttachments([new dom.window.File(['x'], 'x.txt')]); }),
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
