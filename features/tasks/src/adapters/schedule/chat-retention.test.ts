import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { runChatRetention } from '@difm/scheduler';
import { bindChatRetention } from './chat-retention.ts';

const owner = { scopeId: 'difm', ownerKind: 'user', ownerId: 'desktop-operator' };
const liveChat = 'NOT EXISTS (SELECT 1 FROM trashed_chats WHERE id = c.id)';

function seedChats(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE ai_chats (
      id TEXT PRIMARY KEY, scope_id TEXT, owner_kind TEXT, owner_id TEXT,
      title TEXT, updated_at INTEGER, pinned_at INTEGER
    );
    CREATE TABLE ai_chat_messages (
      conversation_id TEXT, content TEXT, events_json TEXT, attachments_json TEXT, run_status TEXT
    );
    CREATE TABLE desktop_chat_runs (conversationId TEXT, saved INTEGER);
    CREATE TABLE trashed_chats (id TEXT PRIMARY KEY, turn TEXT);
    INSERT INTO desktop_chat_runs VALUES ('active', 0);
    INSERT INTO ai_chat_messages VALUES ('old', 'Text', '{}', '[]', 'succeeded'),
      ('queued', 'Queue', NULL, NULL, 'queued');
  `);
  const insert = db.prepare('INSERT INTO ai_chats VALUES (?, ?, ?, ?, ?, ?, ?)');
  const { scopeId, ownerKind, ownerId } = owner;
  insert.run('pinned-oldest', scopeId, ownerKind, ownerId, 'Pinned', 0, 100);
  insert.run('active', scopeId, ownerKind, ownerId, 'Running', 1, null);
  insert.run('protected', scopeId, ownerKind, ownerId, 'Starting', 2, null);
  insert.run('queued', scopeId, ownerKind, ownerId, 'Queued', 2, null);
  insert.run('foreign', scopeId, ownerKind, 'other', 'Other owner', 2, null);
  insert.run('old', scopeId, ownerKind, ownerId, 'Old chat', 3, null);
  insert.run('newer', scopeId, ownerKind, ownerId, 'Newer chat', 4, null);
  db.exec("INSERT INTO trashed_chats VALUES ('newer', 'previous-run')");
}

test('chat retention moves the oldest eligible chat via the Trash port without deleting history', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    seedChats(db);
    const entries: string[] = [];
    const runId = 'retention-run';
    const chats = bindChatRetention({ db, owner, liveChat, protectedChats: () => ['protected'],
      moveToTrash: (id) => {
        assert.deepEqual(entries, ['Removing Old chat (old)']);
        db.prepare('INSERT INTO trashed_chats VALUES (?, ?)').run(id, runId);
      },
    });
    assert.equal(chats.occupiedBytes(), 13);
    const result = await runChatRetention({ thresholdBytes: 6, chats,
      context: {
        runId, scheduleId: 'schedule', signal: new AbortController().signal,
        limits: { timeMs: 1000, tokens: 0, costMicros: 0 }, reserve: () => {}, check: () => {},
        record: ({ text }) => entries.push(text),
      }, yieldControl: async () => {},
    });
    assert.match(result.summary, /Removed 1 chat/);
    assert.deepEqual(entries, ['Removing Old chat (old)', 'Removed Old chat (old)']);
    assert.equal(db.prepare('SELECT id FROM trashed_chats WHERE turn = ?').get(runId)?.['id'], 'old');
    assert.equal(chats.occupiedBytes(), 5);
    assert.equal(db.prepare("SELECT content FROM ai_chat_messages WHERE conversation_id = 'old'").get()?.['content'], 'Text');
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
