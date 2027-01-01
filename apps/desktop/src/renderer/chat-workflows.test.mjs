import assert from 'node:assert/strict';
import test from 'node:test';
import { ChatPanel, PastChats, retryWith } from '@difm/chat/react';
import { mount, ui } from './workflow-fixture.mjs';

test('a rejected retry releases the send lock and simultaneous retry clicks send just once', async () => {
  const pending = Promise.withResolvers();
  const calls = [];
  const sending = [];
  const conversation = {
    messages: [{ role: 'user', content: 'Summarise' }, { role: 'assistant', content: '' }],
    sendMessage(text) {
      calls.push(text);
      if (calls.length === 1) return pending.promise;
    },
  };
  const pane = { current: { conversation, sendBlocker: null, selection: { agentId: 'codex' } } };
  const retry = retryWith({ pane, submitting: { current: false }, setSending: (value) => sending.push(value), readContext: () => ({}) });
  const input = { acted: false, t: ui.useT() };
  const first = retry(input);
  await retry(input);
  assert.deepEqual(calls, ['Summarise']);
  pending.reject(new Error('engine unavailable'));
  await assert.rejects(first, /engine unavailable/u);
  await retry(input);
  assert.deepEqual(calls, ['Summarise', 'Summarise']);
  assert.deepEqual(sending, [true, false, true, false]);
});

test('without a desktop bridge the assistant still explains where to chat and lets the person close the dock', async (t) => {
  let closed = 0;
  const { main, click, render, button } = await mount(t, ChatPanel, { ui: { ...ui, followAnchor() {} }, dock: { onClose: () => closed++ } });
  assert.match(main.textContent, /desktop app to chat/u);
  await click('Close assistant');
  assert.equal(closed, 1);
  await render({ dock: undefined });
  assert.equal(button('Close assistant'), undefined);
  assert.equal(main.querySelector('section').getAttribute('aria-label'), 'Chat');
});

test('history keeps a cancelled conversation and moves only the confirmed row to Trash', async (t) => {
  const trashed = [];
  const session = { chats: [{ id: 'a', title: 'Map' }, { id: 'b', title: 'Route' }], trash: (id) => trashed.push(id) };
  const { click, render, button } = await mount(t, PastChats, { ui, session });
  await click('Move Map to Trash');
  await click('Cancel');
  assert.deepEqual(trashed, []);
  await click('Move Route to Trash');
  await click('Move to Trash');
  assert.deepEqual(trashed, ['b']);
  await render({ busy: true });
  assert.equal(button('Move Map to Trash').disabled, true);
  assert.equal(button('New chat').disabled, false);
  await render({ busy: true, session: { ...session, loading: true } });
  assert.equal(button('New chat').disabled, true);
});

test('empty history offers a new chat unless the active chat is already blank', async (t) => {
  const session = { chats: [] };
  const { main, button, render } = await mount(t, PastChats, { ui, session });
  assert.match(main.textContent, /No chats yet/u);
  assert.equal(button('New chat').disabled, false);
  await render({ session: { ...session, active: { id: 'blank', messageCount: 0 } } });
  assert.equal(button('New chat').disabled, true);
});

test('streaming allows navigation but a pending selection prevents switching twice', async (t) => {
  const opened = [];
  const session = { chats: [{ id: 'a', title: 'Map' }], create: () => opened.push('new'), select: ({ id }) => opened.push(id) };
  const { main, click, render, button } = await mount(t, PastChats, { ui, session, busy: true });
  const row = () => main.querySelector('.difm-past-chat-open');
  assert.equal(button('Rename Map').disabled, true);
  await click('New chat');
  await click('Map');
  assert.deepEqual(opened, ['new', 'a']);
  await render({ session: { ...session, loading: true } });
  assert.equal(row().disabled, true);
  await click('Map');
  await click('New chat');
  assert.deepEqual(opened, ['new', 'a']);
});
