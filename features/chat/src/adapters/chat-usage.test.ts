import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { bindChatUsage } from './chat-usage.ts';

const day = 86_400_000;
const now = new Date(2026, 5, 15, 12).getTime();

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE ai_chats (id TEXT PRIMARY KEY, title TEXT, hidden INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE ai_chat_messages (conversation_id TEXT, run_id TEXT, run_status TEXT, agent_id TEXT);
    CREATE TABLE desktop_chat_runs (runId TEXT PRIMARY KEY, conversationId TEXT, agentId TEXT, saved INTEGER);
    CREATE TABLE jini_event_log_entries (run_id TEXT, cursor INTEGER, event TEXT, data TEXT, recorded_at INTEGER);
  `);
  const chat = db.prepare('INSERT INTO ai_chats (id, title, hidden) VALUES (?, ?, ?)');
  const run = db.prepare('INSERT INTO desktop_chat_runs VALUES (?, ?, ?, ?)');
  const message = db.prepare('INSERT INTO ai_chat_messages VALUES (?, ?, ?, ?)');
  const event = db.prepare("INSERT INTO jini_event_log_entries VALUES (?, ?, 'agent', ?, ?)");
  const events = (runId: string, at: number, ...payloads: object[]) =>
    payloads.forEach((payload, cursor) => event.run(runId, cursor, JSON.stringify(payload), at));
  const read = bindChatUsage({ db, liveChat: 'ai_chats.hidden = 0' }, { now: () => now });
  return { chat, run, message, events, read };
}

test('chat usage totals each finished turn once, by period, engine, model and chat', () => {
  const { chat, run, message, events, read } = fixture();
  chat.run('a', 'Lease', 0);
  chat.run('gone', 'In trash', 1);
  const claude = (input: number, total: number) => ({ type: 'usage', costUsd: null, cumulativeCostUsd: total, costSessionId: 's',
    usage: { input_tokens: input, output_tokens: 5, cache_creation_input_tokens: 2, cache_read_input_tokens: 100 } });
  run.run('old', 'a', 'claude', 1);
  events('old', now - 10 * day, { type: 'status', label: 'initializing', model: 'opus' }, claude(10, 0.5));
  run.run('new', 'a', 'claude', 1);
  message.run('a', 'new', 'succeeded', 'claude');
  events('new', now - 1000, { type: 'status', label: 'initializing', model: 'opus' }, claude(20, 0.75));
  // A messaging app's reply has a message but no desktop run row.
  message.run('gone', 'phone', 'succeeded', 'codex');
  events('phone', now - 2000, { type: 'usage', usage: { input_tokens: 900, output_tokens: 90 } });
  run.run('running', 'a', 'claude', 0);
  events('running', now, claude(999, 9));

  const usage = read({});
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

test('chat usage for one chat covers all time and leaves cost absent when no engine reported it', () => {
  const { chat, run, events, read } = fixture();
  chat.run('a', null, 0);
  run.run('ancient', 'a', 'fast', 1);
  events('ancient', now - 100 * day, { type: 'usage', usage: { input_tokens: 3, output_tokens: 4 } });
  run.run('silent', 'a', 'claude', 1);
  events('silent', now - 100 * day, { type: 'status', label: 'initializing' });

  const usage = read({ conversationId: 'a' });
  assert.equal(usage.thirtyDays.turns, 0);
  assert.equal(usage.chats[0]?.turns, 2);
  assert.equal(usage.chats[0]?.turnsWithoutTokens, 1);
  assert.equal(usage.chats[0]?.inputTokens, 3);
  assert.equal('costUsd' in usage.chats[0]!, false);
  assert.deepEqual(read({ conversationId: 'other' }).chats, []);
});
