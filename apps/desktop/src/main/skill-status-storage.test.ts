import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { initializeTrash } from './composition/bridges/admin-storage.ts';
import { openChatDatabase } from './composition/bridges/chat-adapters.ts';
import { sqliteClient, sqliteTransaction } from './sqlite-client.ts';

async function benchmarkStatus({ t, conversations, reference, samples }: {
  t: TestContext; conversations: ReturnType<typeof openChatDatabase>['conversations'];
  reference: { conversationId: string; runId: string }; samples: number;
}): Promise<void> {
  for (let trial = 0; trial < 5; trial++) {
    const start = performance.now();
    const transcript = await conversations.loadMessages(reference);
    assert.equal(transcript.find(({ runId }) => runId === reference.runId)?.runId, reference.runId);
    const baseline = performance.now() - start;
    const lookupStart = performance.now();
    assert.equal(conversations.completedReplyRun(reference), reference.runId);
    t.diagnostic(`Status lookup with ${samples} messages, baseline ${baseline.toFixed(2)} ms, new ${(performance.now() - lookupStart).toFixed(2)} ms`);
  }
}

void test('skill status looks up only a completed reply from the requested live chat', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const { conversations } = openChatDatabase({
    userData: '', db, client: sqliteClient({ db, file: ':memory:' }), sqliteTransaction,
    upgrades: () => [], isBrowserTool: () => false, liveChat: "ai_chats.id != 'hidden-chat'",
    initializeTrash,
  });
  await conversations.ensure({ id: 'fixture-chat' });
  const add = db.prepare(`INSERT INTO ai_chat_messages
    (id, conversation_id, role, content, run_id, run_status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`);
  const samples = process.env.DIFM_BENCH_SKILL_STATUS ? 8_000 : 4;
  const content = 'Synthetic transcript text. '.repeat(160);
  for (let position = 0; position < samples; position++) {
    const user = position % 2 === 0;
    add.run(`message-${position}`, 'fixture-chat', user ? 'user' : 'assistant',
      content, user ? null : `run-${position}`, user ? null : 'succeeded', position);
  }
  add.run('cancelled', 'fixture-chat', 'assistant', '', 'cancelled', 'canceled', samples);
  await conversations.ensure({ id: 'hidden-chat' });
  add.run('hidden-user', 'hidden-chat', 'user', '', null, null, 0);
  add.run('hidden-reply', 'hidden-chat', 'assistant', '', 'hidden-run', 'succeeded', 1);
  const reference = { conversationId: 'fixture-chat', runId: `run-${samples - 1}` };
  assert.equal(conversations.completedReplyRun(reference), reference.runId);
  assert.equal(conversations.completedReplyRun({ ...reference, runId: 'old', replyId: `message-${samples - 1}` }), reference.runId);
  assert.equal(conversations.completedReplyRun({ ...reference, runId: 'cancelled' }), null);
  // A chat that cannot be read fails the same way as loading its transcript does.
  for (const conversationId of ['hidden-chat', 'missing-chat']) {
    await assert.rejects(async () => conversations.loadMessages({ conversationId }), /This conversation is unavailable\./u);
    assert.throws(() => conversations.completedReplyRun({ conversationId, runId: 'hidden-run' }), /This conversation is unavailable\./u);
  }
  if (process.env.DIFM_BENCH_SKILL_STATUS) await benchmarkStatus({ t, conversations, reference, samples });
});

void test('splitting chat history copies only the prefix under new message IDs', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const { conversations } = openChatDatabase({
    userData: '', db, client: sqliteClient({ db, file: ':memory:' }), sqliteTransaction,
    upgrades: () => [], isBrowserTool: () => false, liveChat: '1', initializeTrash,
  });
  const conversationId = 'source';
  await conversations.ensure({ id: conversationId });
  await conversations.saveMessage({ conversationId, message: { id: 'question', role: 'user', content: 'Where is the garden?' } });
  await conversations.saveMessage({ conversationId, message: { id: 'reply', role: 'assistant', content: 'Near the orchard.', runId: 'run', runStatus: 'succeeded' } });
  await conversations.saveMessage({ conversationId, message: { id: 'next', role: 'user', content: 'Is it open?' } });
  const original = await conversations.loadMessages({ conversationId });
  assert.equal(await conversations.fork({ conversationId, messageId: 'missing' }), null);
  assert.equal((await conversations.list({})).length, 1);
  const split = await conversations.fork({ conversationId, messageId: 'reply' });
  assert.ok(split);
  const prefix = await conversations.loadMessages({ conversationId: split.id });
  assert.deepEqual(prefix.map(({ content }) => content), original.slice(0, 2).map(({ content }) => content));
  assert.ok(prefix.every(({ id, runId }) => !runId && !original.some((message) => message.id === id)));
  assert.deepEqual(await conversations.loadMessages({ conversationId }), original);
});

test('a long first message ends its generated title before the URL with an ellipsis', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const { conversations } = openChatDatabase({
    userData: '', db, client: sqliteClient({ db, file: ':memory:' }), sqliteTransaction,
    upgrades: () => [], isBrowserTool: () => false, liveChat: '1', initializeTrash,
  });
  const conversationId = 'title';
  const topic = 'Compare the two reports and check the source here';
  await conversations.ensure({ id: conversationId });
  await conversations.saveMessage({ conversationId, message: { id: 'first', role: 'user', content: topic + ' http://127.0.0.1/report' } });
  assert.equal((await conversations.list({}))[0]?.title, topic + '…');
});
