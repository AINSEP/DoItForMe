import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement, useState, type ReactNode } from 'react';
import type { ChatAttachment, ChatTransport, StartRunInput } from '@jini-ai/chat';
import { ChatQueueBoundary, ChatQueueFooter, useDesktopChatPane, type HeldMessage } from '@difm/chat/react';

type Pane = ReturnType<typeof useDesktopChatPane>;
const file = (name: string): ChatAttachment => ({ path: 'library:' + name, name, kind: 'file' });

async function mountQueue(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/chat' });
  const globals = { window: dom.window, document: dom.window.document, location: dom.window.location, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.querySelector('main')!);
  const runs: StartRunInput[] = [];
  const uploads: ((files: ChatAttachment[]) => void)[] = [];
  const transport: ChatTransport = {
    startRun: async (input) => { runs.push(input); return { runId: 'run-' + runs.length }; },
    stopRun: async () => {}, reattachRun: async () => {}, fetchRunStatus: async () => null,
  };
  const uploadAttachments = () => new Promise<ChatAttachment[]>((done) => { uploads.push(done); });
  let pane!: Pane;
  let held: readonly HeldMessage[] = [];
  function Chat() {
    pane = useDesktopChatPane({ transport, conversationId: 'queue-' + test.name, agents: [{ id: 'claude', name: 'Claude', available: true }],
      selection: { agentId: 'claude' }, uploadAttachments });
    return null;
  }
  function Surface({ children }: { children?: ReactNode }) {
    const [messages, update] = useState<readonly HeldMessage[]>([]);
    held = messages;
    const ui = { useT: () => (key: string) => key, useI18n: () => ({ t: (key: string) => key, locale: 'en' }) } as never;
    return createElement(ChatQueueBoundary, { messages, update, readContext: () => ({}),
      children: [children, createElement(ChatQueueFooter, { key: 'footer', busy: false, ui })] });
  }
  test.after(async () => {
    await act(async () => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    dom.window.close();
  });
  await act(async () => root.render(createElement(Surface, {}, createElement(Chat, { key: 'chat' }))));
  const run = (work: (current: Pane) => unknown) => act(async () => { await work(pane); });
  const send = async (text: string) => {
    await run((current) => current.composer.typeDraft?.(text));
    await run((current) => current.send());
  };
  return { run, send, runs, held: () => held, pane: () => pane,
    attach: () => run((current) => { void current.addAttachments([new dom.window.File(['x'], 'x.txt')]); }),
    sendHeld: () => act(async () => { dom.window.document.querySelector<HTMLButtonElement>('button')!.click(); }),
    finishUpload: (name: string) => act(async () => { uploads.shift()!([file(name)]); }) };
}

it('keeps the attachments of a message held after Stop', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.finishUpload('notes');
  await chat.send('Second');
  await chat.run((current) => current.conversation.cancel());
  assert.deepEqual(chat.held().map(({ text, attachments }) => ({ text, attachments })), [{ text: 'Second', attachments: [file('notes')] }]);
  await chat.sendHeld();
  assert.deepEqual(chat.runs[1]?.history.at(-1)?.attachments, [file('notes')]);
  assert.equal(chat.held().length, 0);
});

it('waits for an unfinished upload before holding its message after Stop, without sending it', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.send('Second');
  await chat.run((current) => current.conversation.cancel());
  assert.equal(chat.held()[0]?.uploading, 1);
  await chat.finishUpload('late');
  assert.deepEqual(chat.held()[0]?.attachments, [file('late')]);
  assert.equal(chat.pane().queuedMessages.length, 0);
  assert.equal(chat.runs.length, 1);
});

it('adds an unfinished upload once when Stop is pressed again before it finishes', async (test) => {
  const chat = await mountQueue(test);
  await chat.send('First');
  await chat.attach();
  await chat.send('Second');
  await chat.run((current) => current.conversation.cancel());
  await chat.send('Third');
  await chat.send('Fourth');
  await chat.run((current) => current.conversation.cancel());
  assert.deepEqual(chat.held().map(({ text, uploading }) => [text, uploading]), [['Second', 1], ['Fourth', 0]]);
  await chat.finishUpload('late');
  assert.deepEqual(chat.held().map(({ text, uploading, attachments }) => [text, uploading, attachments]),
    [['Second', 0, [file('late')]], ['Fourth', 0, []]]);
});
