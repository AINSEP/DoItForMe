import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { bindChatUsage } from './chat-usage.ts';

const day = 86_400_000;
const now = new Date(2026, 5, 15, 12).getTime();

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE ai_chats (id TEXT PRIMARY KEY, title TEXT, hidden INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE ai_chat_messages (conversation_id TEXT, run_id TEXT, run_status TEXT, agent_id TEXT, created_at INTEGER, ended_at INTEGER);
    CREATE TABLE desktop_chat_runs (runId TEXT PRIMARY KEY, conversationId TEXT, agentId TEXT, saved INTEGER);
    CREATE TABLE jini_event_log_entries (run_id TEXT, cursor INTEGER, event TEXT, data TEXT, recorded_at INTEGER,
      PRIMARY KEY (run_id, cursor));
  `);
  const chat = db.prepare('INSERT INTO ai_chats (id, title, hidden) VALUES (?, ?, ?)');
  const run = db.prepare('INSERT INTO desktop_chat_runs VALUES (?, ?, ?, ?)');
  const insertMessage = db.prepare('INSERT INTO ai_chat_messages VALUES (?, ?, ?, ?, ?, NULL)');
  const touch = db.prepare('UPDATE ai_chats SET updated_at = MAX(updated_at, ?) WHERE id = ?');
  // As the chat store does: saving a reply also moves its chat's updated_at.
  const message = (conversationId: string, runId: string, status: string, agentId: string, at: number) => {
    insertMessage.run(conversationId, runId, status, agentId, at);
    touch.run(at, conversationId);
  };
  const event = db.prepare("INSERT INTO jini_event_log_entries VALUES (?, ?, 'agent', ?, ?)");
  const events = (runId: string, at: number, ...payloads: object[]) =>
    payloads.forEach((payload, cursor) => event.run(runId, cursor, JSON.stringify(payload), at));
  const read = bindChatUsage({ db, liveChat: 'ai_chats.hidden = 0' }, { now: () => now });
  return { db, chat, run, message, events, read };
}

test('chat usage totals each finished turn once, by period, engine, model and chat', async () => {
  const { chat, run, message, events, read } = fixture();
  chat.run('a', 'Lease', 0);
  chat.run('gone', 'In trash', 1);
  const claude = (input: number, total: number) => ({ type: 'usage', costUsd: null, cumulativeCostUsd: total, costSessionId: 's',
    usage: { input_tokens: input, output_tokens: 5, cache_creation_input_tokens: 2, cache_read_input_tokens: 100 } });
  run.run('old', 'a', 'claude', 1);
  message('a', 'old', 'succeeded', 'claude', now - 10 * day);
  events('old', now - 10 * day, { type: 'status', label: 'initializing', model: 'opus' }, claude(10, 0.5));
  run.run('new', 'a', 'claude', 1);
  message('a', 'new', 'succeeded', 'claude', now - 1000);
  events('new', now - 1000, { type: 'status', label: 'initializing', model: 'opus' }, claude(20, 0.75));
  // A messaging app's reply has a message but no desktop run row.
  message('gone', 'phone', 'succeeded', 'codex', now - 2000);
  events('phone', now - 2000, { type: 'usage', usage: { input_tokens: 900, output_tokens: 90 } });
  run.run('running', 'a', 'claude', 0);
  events('running', now, claude(999, 9));

  const usage = await read({});
  assert.deepEqual(usage.today.engines, [
    { engine: 'codex', model: undefined, turns: 1, turnsWithoutTokens: 1, inputTokens: 0, outputTokens: 0, cachedTokens: 0, costTurns: 0 },
    { engine: 'claude', model: 'opus', turns: 1, turnsWithoutTokens: 0, inputTokens: 22, outputTokens: 5, cachedTokens: 100, costTurns: 1, costUsd: 0.25 },
  ]);
  assert.equal(usage.sevenDays.turns, 2);
  assert.equal(usage.thirtyDays.turns, 3);
  assert.equal(usage.thirtyDays.inputTokens, 34);
  assert.equal(usage.thirtyDays.costUsd, 0.75);
  assert.deepEqual(usage.chats.map(({ conversationId, title, turns }) => ({ conversationId, title, turns })),
    [{ conversationId: 'a', title: 'Lease', turns: 2 }]);
});

test('chat usage for one chat covers all time and leaves cost absent when no engine reported it', async () => {
  const { chat, run, message, events, read } = fixture();
  chat.run('a', null, 0);
  run.run('ancient', 'a', 'fast', 1);
  events('ancient', now - 100 * day, { type: 'usage', usage: { input_tokens: 3, output_tokens: 4 } });
  message('a', 'ancient', 'succeeded', 'fast', now - 100 * day);
  run.run('silent', 'a', 'claude', 1);
  events('silent', now - 100 * day, { type: 'status', label: 'initializing' });

  const usage = await read({ conversationId: 'a' });
  assert.equal(usage.thirtyDays.turns, 0);
  assert.equal(usage.chats[0]?.turns, 2);
  assert.equal(usage.chats[0]?.turnsWithoutTokens, 1);
  assert.equal(usage.chats[0]?.inputTokens, 3);
  assert.equal('costUsd' in usage.chats[0]!, false);
  assert.deepEqual((await read({ conversationId: 'other' })).chats, []);
});

test('an older run of a chat still in use offsets the cumulative session cost', async () => {
  const { chat, run, message, events, read } = fixture();
  chat.run('a', 'Long', 0);
  const spent = (total: number) => ({ type: 'usage', cumulativeCostUsd: total, costSessionId: 's', usage: { input_tokens: 1, output_tokens: 1 } });
  for (const [runId, at, total] of [['before', now - 90 * day, 2], ['after', now - day, 2.5]] as const) {
    run.run(runId, 'a', 'claude', 1);
    message('a', runId, 'succeeded', 'claude', at);
    events(runId, at, spent(total));
  }

  const usage = await read({});
  assert.equal(usage.thirtyDays.turns, 1);
  assert.equal(usage.thirtyDays.costUsd, 0.5);
});

test('chat usage does not read a chat with no turn in 30 days unless it is asked for', async () => {
  const { db, chat, run, message, read } = fixture();
  chat.run('stale', 'Renamed lately', 0);
  run.run('broken', 'stale', 'claude', 1);
  message('stale', 'broken', 'succeeded', 'claude', now - 60 * day);
  db.prepare("UPDATE ai_chats SET updated_at = ? WHERE id = 'stale'").run(now);
  // Reading this row would throw, which shows whether it was read.
  db.prepare("INSERT INTO jini_event_log_entries VALUES ('broken', 0, 'agent', 'not json', ?)").run(now - 60 * day);

  assert.equal((await read({})).thirtyDays.turns, 0);
  await assert.rejects(read({ conversationId: 'stale' }), /JSON/u);
});
