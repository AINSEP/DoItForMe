import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import type { LearningMemory } from './context.js';
import { learningDdl } from './migration.js';
import { createLearningStore } from './store.js';
import { createLearningService } from './service.js';

function setup(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(learningDdl());
  db.exec(`CREATE TABLE memory_entries (
    id TEXT PRIMARY KEY, text TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL,
    source TEXT NOT NULL, conversation_id TEXT NOT NULL DEFAULT '', source_run_id TEXT
  ) STRICT;`);
  let memoryIds = 0;
  let eventIds = 0;
  const changed: number[] = [];
  const memory: LearningMemory = {
    propose: ({ runId, draft }) => {
      if (!draft.text.trim()) throw new Error('Enter memory text.');
      if (db.prepare('SELECT id FROM memory_entries WHERE text = ? AND kind = ?').get(draft.text, draft.kind)) return { status: 'duplicate' };
      const id = `mem-${++memoryIds}`;
      db.prepare(`INSERT INTO memory_entries (id, text, kind, state, source, conversation_id, source_run_id)
        VALUES (?, ?, ?, 'candidate', 'assistant', ?, ?)`).run(id, draft.text, draft.kind, draft.conversationId ?? '', runId);
      return { status: 'pending', id };
    },
    decide: ({ id, accept }) => {
      const result = accept
        ? db.prepare("UPDATE memory_entries SET state = 'accepted' WHERE id = ? AND state = 'candidate'").run(id)
        : db.prepare("DELETE FROM memory_entries WHERE id = ? AND state = 'candidate'").run(id);
      if (!result.changes) throw new Error('The memory behind this entry is gone.');
    },
    edit: ({ id, text }) => { db.prepare('UPDATE memory_entries SET text = ? WHERE id = ?').run(text, id); },
    delete: ({ id }) => { db.prepare('DELETE FROM memory_entries WHERE id = ?').run(id); },
  };
  const store = createLearningStore({ db });
  const service = createLearningService({ store, memory, now: () => 1_000, newId: () => `event-${++eventIds}`, changed: () => changed.push(1) });
  const memoryRow = (id: string) => db.prepare('SELECT text, state FROM memory_entries WHERE id = ?').get(id) as { text: string; state: string } | undefined;
  return { db, service, store, changed, memoryRow };
}

test('a safe proposal is applied when auto-apply is on', (t) => {
  const { service, memoryRow, changed } = setup(t);
  const result = service.applyProposal({ draft: { text: 'Prefers morning meetings', kind: 'preference' }, runId: 'run-1', trigger: 'remember' });
  assert.equal(result.status, 'applied');
  assert.equal(memoryRow(result.id!)?.state, 'accepted');
  const event = service.get({ id: result.learningId! });
  assert.deepEqual([event.action, event.status, event.trigger, event.risk, event.riskReasons], ['added', 'applied', 'remember', 'safe', []]);
  assert.equal(event.canUndo, true);
  assert.equal(changed.length, 1);
});

test('a risky proposal waits for review', (t) => {
  const { service, memoryRow } = setup(t);
  const result = service.applyProposal({ draft: { text: 'Send the invoice automatically', kind: 'instruction' }, runId: 'run-2' });
  assert.equal(result.status, 'pending');
  assert.equal(memoryRow(result.id!)?.state, 'candidate');
  const event = service.get({ id: result.learningId! });
  assert.deepEqual([event.status, event.risk, event.riskReasons], ['pending', 'risky', ['outside-effect', 'approval-change', 'money']]);
  assert.equal(event.canUndo, false);
});

test('a duplicate proposal records nothing', (t) => {
  const { service } = setup(t);
  service.applyProposal({ draft: { text: 'Likes tea', kind: 'preference' }, runId: 'run-1' });
  assert.deepEqual(service.applyProposal({ draft: { text: 'Likes tea', kind: 'preference' }, runId: 'run-1' }), { status: 'duplicate' });
});

test('a write-policy refusal is recorded without the text', (t) => {
  const { service } = setup(t);
  const result = service.applyProposal({ draft: { text: '   ', kind: 'fact' }, runId: 'run-1' });
  assert.deepEqual([result.status, result.reason], ['blocked', 'Enter memory text.']);
  const event = service.get({ id: result.learningId! });
  assert.deepEqual([event.action, event.status, event.targetKey, event.afterText, event.risk, event.riskReasons],
    ['blocked', 'rejected', '', null, 'risky', ['write-policy']]);
});

test('only three safe proposals apply per turn', (t) => {
  const { service } = setup(t);
  const drafts = Array.from({ length: 4 }, (_, i) => ({ text: `Preference ${i}`, kind: 'preference' as const }));
  assert.deepEqual(drafts.map((draft) => service.applyProposal({ draft, runId: 'run-1' }).status), ['applied', 'applied', 'applied', 'pending']);
});

test('the feed pages and filters ledger entries', (t) => {
  const { service } = setup(t);
  for (let i = 0; i < 31; i += 1) service.applyProposal({ draft: { text: `Note ${i}`, kind: 'fact' }, runId: `run-${i}` });
  const first = service.feed({});
  assert.equal(first.events.length, 30);
  assert.equal(first.nextOffset, 30);
  assert.equal(first.pendingCount, 0);
  const second = service.feed({ offset: 30 });
  assert.equal(second.events.length, 1);
  assert.equal(second.nextOffset, null);
  assert.equal(service.feed({ query: 'Note 7' }).events.length, 1);
  assert.equal(service.feed({ query: '%' }).events.length, 0);
});

test('feed backfills memory candidates that predate the ledger', (t) => {
  const { db, service } = setup(t);
  db.prepare(`INSERT INTO memory_entries (id, text, kind, state, source, conversation_id, source_run_id)
    VALUES ('old', 'Old candidate', 'fact', 'candidate', 'assistant', '', 'run-old')`).run();
  const page = service.feed({});
  assert.equal(page.pendingCount, 1);
  assert.deepEqual(page.events.map(({ action, status, trigger, targetKey }) => ({ action, status, trigger, targetKey })),
    [{ action: 'added', status: 'pending', trigger: 'ai', targetKey: 'old' }]);
  assert.equal(service.feed({}).events.length, 1);
});

test('deciding a pending entry accepts or rejects its candidate', (t) => {
  const { service, memoryRow } = setup(t);
  const proposal = service.applyProposal({ draft: { text: 'Send it', kind: 'instruction' }, runId: 'run-1' });
  assert.equal(service.decide({ id: proposal.learningId!, accept: true }).status, 'applied');
  assert.equal(memoryRow(proposal.id!)?.state, 'accepted');
  const other = service.applyProposal({ draft: { text: 'Send it now', kind: 'instruction' }, runId: 'run-2' });
  assert.equal(service.decide({ id: other.learningId!, accept: false }).status, 'rejected');
  assert.equal(memoryRow(other.id!), undefined);
  assert.throws(() => service.decide({ id: proposal.learningId!, accept: true }), /not waiting for review/u);
});

test('editing a memory entry updates it and records the edit', (t) => {
  const { service, memoryRow } = setup(t);
  const applied = service.applyProposal({ draft: { text: 'Likes tea', kind: 'preference' }, runId: 'run-1' });
  const edited = service.edit({ id: applied.learningId!, text: 'Likes coffee' });
  assert.deepEqual([edited.action, edited.status], ['edited', 'applied']);
  assert.equal(memoryRow(applied.id!)?.text, 'Likes coffee');
  const pending = service.applyProposal({ draft: { text: 'Send it', kind: 'instruction' }, runId: 'run-2' });
  const retexted = service.edit({ id: pending.learningId!, text: 'Send it later' });
  assert.deepEqual([retexted.status, retexted.afterText], ['pending', 'Send it later']);
  assert.throws(() => service.edit({ id: 'missing', text: 'Nope' }), /no longer exists/u);
});

test('an applied addition can be undone only while the memory is unchanged', (t) => {
  const { service, memoryRow } = setup(t);
  const applied = service.applyProposal({ draft: { text: 'Likes tea', kind: 'preference' }, runId: 'run-1' });
  service.edit({ id: applied.learningId!, text: 'Likes coffee' });
  assert.throws(() => service.undo({ id: applied.learningId! }), /changed since this entry/u);
  const pending = service.applyProposal({ draft: { text: 'Send it', kind: 'instruction' }, runId: 'run-2' });
  assert.throws(() => service.undo({ id: pending.learningId! }), /Only an applied memory change/u);
  const fresh = service.applyProposal({ draft: { text: 'Likes oat milk', kind: 'preference' }, runId: 'run-3' });
  assert.equal(service.undo({ id: fresh.learningId! }).status, 'undone');
  assert.equal(memoryRow(fresh.id!), undefined);
});

test('settings, review counts and message attachment persist', (t) => {
  const { service } = setup(t);
  assert.deepEqual(service.settings(), { autoApply: true, paused: false, dailyCap: 20, reviewModel: null, reviewReasoning: null, reviewsToday: 0 });
  service.saveSettings({ paused: true, dailyCap: 5 });
  assert.deepEqual(service.settings(), { autoApply: true, paused: true, dailyCap: 5, reviewModel: null, reviewReasoning: null, reviewsToday: 0 });
  service.countReview();
  service.countReview();
  assert.equal(service.settings().reviewsToday, 2);
  const proposal = service.applyProposal({ draft: { text: 'Likes tea', kind: 'preference' }, runId: 'run-1' });
  service.attachMessage({ runId: 'run-1', conversationId: 'chat-1', messageId: 'msg-1' });
  const event = service.get({ id: proposal.learningId! });
  assert.deepEqual([event.sourceConversationId, event.sourceMessageId], ['chat-1', 'msg-1']);
});

test('a run reports what it already learned', (t) => {
  const { service } = setup(t);
  assert.equal(service.alreadyLearned('run-1'), false);
  service.applyProposal({ draft: { text: 'Likes tea', kind: 'preference' }, runId: 'run-1' });
  assert.equal(service.alreadyLearned('run-1'), true);
  assert.equal(service.reviewApplied('run-1'), 1);
});

for (const outcome of ['success', 'assertion failure'] as const) {
  test(`the SQLite fixture closes after ${outcome}`, (t) => {
    const db = setup(t).db;
    t.after(() => {
      try {
        assert.equal(db.isOpen, false, 'The SQLite fixture must close its connection.');
      } finally {
        if (db.isOpen) db.close();
      }
    });
    assert.equal(db.isOpen, true);
    if (outcome === 'assertion failure') {
      assert.throws(() => assert.fail('Forced fixture assertion failure.'), { code: 'ERR_ASSERTION' });
    }
  });
}
