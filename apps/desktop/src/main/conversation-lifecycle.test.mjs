import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createChatRunStore, openChatDatabase } from '@difm/chat/adapters';
import { initializeTrash } from '@difm/admin/adapters';
import { CommandRegistry } from '@difm/commands';
import { sqliteClient, sqliteTransaction } from './sqlite-client.ts';
import { registerBatchReview } from './desktop-chat-main.ts';
import { bindCommandSurface } from './commands/mcp.ts';

function history(t) {
  const userData = mkdtempSync(join(tmpdir(), 'conversation-'));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  mkdirSync(join(userData, 'chats'));
  const file = join(userData, 'history.sqlite');
  function open() {
    const db = new DatabaseSync(file);
    t.after(() => { if (db.isOpen) db.close(); });
    const ports = openChatDatabase({ db, userData, client: sqliteClient({ db, file }), sqliteTransaction,
      initializeTrash, upgrades: () => [], isBrowserTool: () => false, liveChat: '1' });
    const runs = createChatRunStore({ db, saveMessage: ports.conversations.saveMessage,
      setSessionId: ports.sessions.setSessionId, getSessionId: ports.sessions.getSessionId });
    return { ...ports, runs };
  }
  return { open, legacy: join(userData, 'chats', 'conversations.json') };
}

const link = { conversationId: 'topic', messageId: 'reply', agentId: 'codex', runId: 'turn', sessionKey: 'fixture' };
const reply = { content: 'Saved reply', events: [], status: 'succeeded' };
const user = { id: 'question', role: 'user', content: 'First question\nSecond line' };

test('a damaged legacy transcript stops new conversations and preserves the original for repair', async (t) => {
  const { open, legacy } = history(t);
  writeFileSync(legacy, '{"conversations":[');
  const { conversations, eventLog } = open();
  await eventLog;
  await assert.rejects(async () => conversations.create(), /original file was preserved/u);
  await assert.rejects(async () => conversations.list(), /could not be read/u);
  assert.equal(readFileSync(legacy, 'utf8'), '{"conversations":[');
});

test('two database connections see the same conversation and a manual rename survives another question', async (t) => {
  const { open } = history(t);
  const a = open();
  await a.conversations.ensure({ id: 'topic' });
  const b = open();
  await a.conversations.saveMessage({ conversationId: 'topic', message: user });
  assert.equal((await b.conversations.list())[0].title, 'First question');
  await b.conversations.rename({ id: 'topic', title: 'Travel ideas' });
  await a.conversations.saveMessage({ conversationId: 'topic', message: { ...user, id: 'next', content: 'Another' } });
  assert.equal((await a.conversations.list())[0].title, 'Travel ideas');
  assert.deepEqual((await b.conversations.loadMessages(link)).map((row) => row.id), ['question', 'next']);
});

test('a saved reply resumes only for the same conversation, engine, settings and preceding answer', async (t) => {
  const { conversations, runs } = history(t).open();
  await conversations.ensure({ id: 'topic' });
  runs.start(link);
  const resume = { ...link, previousReply: 'reply' };
  assert.equal(await runs.resume(resume), undefined);
  await runs.finish({ link, reply, sessionId: '00000000-0000-4000-8000-000000000001' });
  assert.equal(await runs.resume(resume), '00000000-0000-4000-8000-000000000001');
  for (const change of [{ previousReply: 'older' }, { agentId: 'other' }, { sessionKey: 'new' }, { conversationId: 'elsewhere' }]) {
    assert.equal(await runs.resume({ ...resume, ...change }), undefined);
  }
});

test('reopening a database with an unfinished turn leaves one interrupted reply and sends no live review', async (t) => {
  const { open } = history(t);
  const first = open();
  await first.eventLog;
  await first.conversations.ensure({ id: 'topic' });
  await first.conversations.saveMessage({ ...link, message: user });
  first.runs.start(link);
  first.db.close();
  const { runs, conversations, eventLog } = open();
  const notifications = [];
  runs.onSettled((event) => notifications.push(event));
  await runs.recover({ eventLog: await eventLog });
  await runs.recover({ eventLog: await eventLog });
  const messages = await conversations.loadMessages(link);
  assert.deepEqual(messages.map((row) => row.id), ['question', 'reply']);
  assert.equal(messages[1].runStatus, 'failed');
  assert.match(messages[1].content, /interrupt/iu);
  assert.deepEqual(notifications, []);
});

function review(approveInChat) {
  const registry = new CommandRegistry({ newId: randomUUID, now: Date.now, log() {}, approve: async () => false });
  registerBatchReview(registry, () => undefined);
  const mount = bindCommandSurface({ registry, keywords: () => ({}), scopeOf: () => ({
    libraryChatId: 'topic', toolProfile: 'full', externalWritesAllowed: false, approveInChat,
    workspace: { page: 'dashboard', timeZone: 'UTC' },
  }) });
  return async (actions) => {
    const result = await mount.executeTool({ runId: 'turn', commit: (input, signal) => mount.bridge.handler({
      executionId: randomUUID(), principal: { id: 'desktop-operator', roles: ['owner'] },
      run: { id: 'turn' }, input, signal: signal ?? new AbortController().signal,
    }) }, { name: 'execute_delegated_tool', input: { toolId: 'chat.reviewActions', input: { actions } } });
    assert.ok(!result.isError, String(result.content));
    return JSON.parse(result.content);
  };
}

const actions = ['one', 'two'].map((id) => ({ tool: 'library.delete', target: { id }, recommended: true }));

test('a batch review returns just the chosen item and drops the selection on cancellation', async () => {
  let accept = true;
  const ask = review(async ({ batch }) => {
    batch.accepted([1]);
    return accept;
  });
  assert.deepEqual(await ask(actions), { approved: [1] });
  accept = false;
  assert.deepEqual(await ask(actions), { approved: [] });
});

test('a chat without an approval surface grants no batch actions', async () => {
  assert.deepEqual(await review(undefined)(actions), { approved: [] });
});
