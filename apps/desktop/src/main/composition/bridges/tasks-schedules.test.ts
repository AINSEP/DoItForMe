import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { CHAT_HISTORY_DDL } from '@jini-ai/chat/store/sqlite';
import { SQLITE_EVENT_LOG_SCHEMA } from '@jini-ai/daemon/store/event-log/sqlite';
import { runChatRetention } from '@difm/scheduler';
import { createChatRunStore } from './chat-adapters.ts';
import { createTrashService } from './admin-storage.ts';
import { bindChatTrash } from './admin-trash-chat.ts';
import { bindDesktopChatRetention } from './tasks-schedules.ts';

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

test('chat retention moves the oldest eligible chat to Trash and preserves its events until purge', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  try {
    seedChats({ db });
    const entries: string[] = [];
    const trash = createTrashService({ db, retention: () => 30, changed: () => {} });
    const protectedChats = () => ['protected'];
    bindChatTrash({ db, trash, changed: () => {}, protectedChats });
    const result = await runChatRetention({ thresholdBytes: 1,
      chats: bindDesktopChatRetention({ db, protectedChats, trash, runId: 'retention-run' }),
      context: {
        runId: 'retention-run', scheduleId: 'schedule', signal: new AbortController().signal,
        limits: { timeMs: 1000, tokens: 0, costMicros: 0 }, reserve: () => {}, check: () => {},
        record: ({ text }) => entries.push(text),
      }, yieldControl: async () => {},
    });
    assert.match(result.summary, /Removed 1 chat/);
    assert.deepEqual(entries, ['Removing Old chat (old)', 'Removed Old chat (old)']);
    const [item] = trash.list();
    assert.equal(item?.recordId, 'old');
    assert.ok(db.prepare("SELECT id FROM ai_chat_messages WHERE id = 'old-msg'").get());
    assert.ok(db.prepare("SELECT run_id FROM jini_event_log_entries WHERE run_id = 'old-run'").get());
    assert.equal(trash.purge([item!.id]).completed.length, 1);
    const remaining = db.prepare('SELECT id FROM ai_chats ORDER BY updated_at').all().map(({ id }) => id);
    assert.deepEqual(remaining, ['pinned-oldest', 'active', 'protected', 'newer']);
    assert.equal(db.prepare("SELECT id FROM ai_chat_messages WHERE id = 'old-msg'").get(), undefined);
    assert.equal(db.prepare("SELECT run_id FROM jini_event_log_entries WHERE run_id = 'old-run'").get(), undefined);
  } finally {
    db.close();
  }
});
