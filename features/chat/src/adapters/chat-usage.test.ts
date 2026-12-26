import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { withSyncSqliteTransaction } from '@jini-ai/db/kernel/sqlite';
import { bindChatUsage, migrateChatUsage } from './chat-usage-store.ts';

const day = 86_400_000;
const now = new Date(2026, 5, 15, 12).getTime();

async function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE ai_chats (id TEXT PRIMARY KEY, title TEXT, hidden INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE ai_chat_messages (conversation_id TEXT, run_id TEXT, run_status TEXT, agent_id TEXT, created_at INTEGER, ended_at INTEGER, role TEXT DEFAULT 'assistant');
    CREATE TABLE desktop_chat_runs (runId TEXT PRIMARY KEY, conversationId TEXT, agentId TEXT, saved INTEGER);
    CREATE TABLE jini_event_log_entries (run_id TEXT, cursor INTEGER, event TEXT, data TEXT, recorded_at INTEGER,
      PRIMARY KEY (run_id, cursor));
  `);
  await migrateChatUsage({
    name: ':memory:', memory: true, exec: (sql) => db.exec(sql),
    close: () => db.close(),
    pragma: (sql) => db.prepare(`PRAGMA ${sql}`).all(),
    get inTransaction() { return db.isTransaction; },
    prepare: (sql) => {
      const statement = db.prepare(sql);
      const bindings = (args: unknown[]) => (args.length === 1 && Array.isArray(args[0]) ? args[0] : args) as SQLInputValue[];
      return { reader: statement.columns().length > 0,
        all: (...args) => statement.all(...bindings(args)),
        run: (...args) => statement.run(...bindings(args)),
        iterate: (...args) => statement.iterate(...bindings(args)) };
    },
  });
  const chat = db.prepare('INSERT INTO ai_chats (id, title, hidden) VALUES (?, ?, ?)');
  const run = db.prepare('INSERT INTO desktop_chat_runs VALUES (?, ?, ?, ?)');
  const insertMessage = db.prepare('INSERT INTO ai_chat_messages (conversation_id, run_id, run_status, agent_id, created_at) VALUES (?, ?, ?, ?, ?)');
  const touch = db.prepare('UPDATE ai_chats SET updated_at = MAX(updated_at, ?) WHERE id = ?');
  // As the chat store does: saving a reply also moves its chat's updated_at.
  const message = (conversationId: string, runId: string, status: string, agentId: string, at: number) => {
    insertMessage.run(conversationId, runId, status, agentId, at);
    touch.run(at, conversationId);
  };
  const event = db.prepare("INSERT INTO jini_event_log_entries VALUES (?, ?, 'agent', ?, ?)");
  const events = (runId: string, at: number, ...payloads: object[]) =>
    payloads.forEach((payload, cursor) => event.run(runId, cursor, JSON.stringify(payload), at));
  const usage = bindChatUsage({ db, liveChat: 'ai_chats.hidden = 0',
    sqliteTransaction: ({ work }) => withSyncSqliteTransaction({ db, work }) }, { now: () => now });
  const read = async (input: Parameters<typeof usage.read>[0]) => { await usage.backfill(); return usage.read(input); };
  return { db, chat, run, message, events, usage, read };
}

test('chat usage totals each finished turn once, by period, engine, model and chat', async (t) => {
  const { chat, run, message, events, read } = await fixture(t);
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

test('chat usage for one chat covers all time and leaves cost absent when no engine reported it', async (t) => {
  const { chat, run, message, events, read } = await fixture(t);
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

test('an older run of a chat still in use offsets the cumulative session cost', async (t) => {
  const { chat, run, message, events, read } = await fixture(t);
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

test('usage reads only the app ledger after an idempotent backfill', async (t) => {
  const { db, chat, run, message, usage, events } = await fixture(t);
  chat.run('stale', 'Renamed lately', 0);
  run.run('old', 'stale', 'claude', 1);
  message('stale', 'old', 'succeeded', 'claude', now - 60 * day);
  db.prepare("UPDATE ai_chats SET updated_at = ? WHERE id = 'stale'").run(now);
  events('old', now - 60 * day, { type: 'usage', costUsd: 0.25, usage: { input_tokens: 1, output_tokens: 2 } });
  // The following comment describes the legacy reader and its regression fixture.

  // Reading this row would throw, which shows whether it was read.
  db.prepare("INSERT INTO jini_event_log_entries VALUES ('old', 1, 'agent', 'not json', ?)").run(now - 60 * day);
  await usage.backfill();
  await usage.backfill();
  db.exec('ALTER TABLE jini_event_log_entries RENAME TO old_events');
  assert.equal((await usage.read({})).thirtyDays.turns, 0);
  const old = (await usage.read({ conversationId: 'stale' })).chats[0];
  assert.equal(old?.turns, 1);
  assert.equal(old.costUsd, 0.25);
  assert.equal(old.inputTokens, 1);
});

test('late recovery and live replies reconcile the same session after log rollover', async (t) => {
  const { db, chat, run, events, usage } = await fixture(t);
  chat.run('a', 'Session', 0);
  const event = (total: number) => ({ type: 'usage', cumulativeCostUsd: total, costSessionId: 'shared' });
  events('live', now - 2 * day, event(2.5));
  usage.record({ runId: 'live', conversationId: 'a', engine: 'claude' });
  run.run('recovered', 'a', 'claude', 1);
  events('recovered', now - 100 * day, event(2));
  await usage.backfill();
  db.exec(`ALTER TABLE jini_event_log_entries RENAME TO old_events;
    CREATE TABLE jini_event_log_entries AS SELECT * FROM old_events WHERE 0`);
  db.prepare("INSERT INTO jini_event_log_entries VALUES ('next', 0, 'agent', ?, ?)").run(JSON.stringify(event(3)), now);
  usage.record({ runId: 'next', conversationId: 'a', engine: 'claude' });
  usage.record({ runId: 'next', conversationId: 'a', engine: 'claude' });
  const result = await usage.read({ conversationId: 'a' });
  assert.equal(result.chats[0]?.turns, 3);
  assert.equal(result.chats[0]?.costUsd, 3);
  assert.equal(result.thirtyDays.turns, 2);
  assert.equal(result.thirtyDays.costUsd, 1);
});
