import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { CHAT_HISTORY_DDL } from '@jini-ai/chat/store/sqlite';
import { SQLITE_EVENT_LOG_SCHEMA } from '@jini-ai/daemon/store/event-log/sqlite';
import { runChatRetention } from '@difm/scheduler';
import { createChatRunStore } from '../chat-runs.ts';
import { bindChatRetention } from './chat-retention.ts';

function seedChats({ db }: { db: DatabaseSync }) {
  db.exec(`${CHAT_HISTORY_DDL}\n${SQLITE_EVENT_LOG_SCHEMA}`);
  const runs = createChatRunStore({ db, saveMessage: () => {}, setSessionId: async () => {} });
  const insert = db.prepare(`INSERT INTO ai_chats (id, scope_id, owner_kind, owner_id, title, created_at, updated_at, pinned_at)
    VALUES (?, 'difm', 'user', 'desktop-operator', ?, 0, ?, ?)`);
  insert.run('pinned-oldest', 'Pinned', 0, 100);
  insert.run('active', 'Running', 1, null);
  insert.run('protected', 'Starting', 2, null);
  insert.run('old', 'Old chat', 3, null);
  insert.run('newer', 'Newer chat', 4, null);
  runs.start({ runId: 'active-run', conversationId: 'active', messageId: 'active-message', agentId: 'local' });
  db.exec(`INSERT INTO ai_chat_messages (id, conversation_id, role, content, run_id, run_status, position, created_at)
    VALUES ('old-msg', 'old', 'assistant', 'Test', 'old-run', 'succeeded', 0, 0);
    INSERT INTO jini_event_log_runs VALUES ('old-run', 2);
    INSERT INTO jini_event_log_entries (run_id, cursor, event, data, recorded_at) VALUES ('old-run', 1, 'end', '{}', 0);`);
}

test('chat retention deletes oldest eligible chats and their events, protecting pinned and in-flight chats', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    seedChats({ db });
    const entries: string[] = [];
    const result = await runChatRetention({ thresholdBytes: 1,
      chats: bindChatRetention({ db, protectedChat: () => 'protected' }),
      context: {
        runId: 'retention-run', scheduleId: 'schedule', signal: new AbortController().signal,
        limits: { timeMs: 1000, tokens: 0, costMicros: 0 }, reserve: () => {}, check: () => {},
        record: ({ text }) => entries.push(text),
      }, yieldControl: async () => {},
    });
    assert.match(result.summary, /Removed 2 chats/);
    assert.deepEqual(entries, ['Removing Old chat (old)', 'Removed Old chat (old)', 'Removing Newer chat (newer)', 'Removed Newer chat (newer)']);
    const remaining = db.prepare('SELECT id FROM ai_chats ORDER BY updated_at').all().map(({ id }) => id);
    assert.deepEqual(remaining, ['pinned-oldest', 'active', 'protected']);
    assert.equal(db.prepare("SELECT id FROM ai_chat_messages WHERE id = 'old-msg'").get(), undefined);
    assert.equal(db.prepare("SELECT run_id FROM jini_event_log_entries WHERE run_id = 'old-run'").get(), undefined);
  } finally {
    db.close();
  }
});

test('chat retention rechecks current size after other maintenance can run', async () => {
  let bytes = 3;
  let removals = 0;
  const result = await runChatRetention({ thresholdBytes: 1,
    chats: {
      occupiedBytes: () => bytes,
      removeOldest: ({ beforeRemove }) => {
        const chat = { id: String(++removals), title: null };
        beforeRemove(chat);
        bytes -= 1;
        return chat;
      },
    },
    context: {
      runId: 'retention-run', scheduleId: 'schedule', signal: new AbortController().signal,
      limits: { timeMs: 1000, tokens: 0, costMicros: 0 }, reserve: () => {}, check: () => {}, record: () => {},
    },
    yieldControl: async () => { bytes -= 1; },
  });
  assert.match(result.summary, /Removed 1 chat\./);
  assert.equal(removals, 1);
});
