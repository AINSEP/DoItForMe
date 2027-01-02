import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createMessageDrafts } from '../dist/adapters/messaging/drafts.js';
import { bindMessageDraftTools } from '../dist/tools/index.js';

// Mirrors app storage step 0007.
const table = `CREATE TABLE message_drafts (id TEXT NOT NULL PRIMARY KEY, channel TEXT NOT NULL, pairing_id TEXT NOT NULL, text TEXT NOT NULL,
  files TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0), state TEXT NOT NULL CHECK (state IN ('draft','sending','sent','unknown','cancelled')),
  unsure INTEGER NOT NULL CHECK (unsure IN (0, 1)), updated_at INTEGER NOT NULL) STRICT`;

function fixture({ sendResult = { status: 'sent', messageId: '1' }, onApprove } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(table);
  const log = { cards: [], texts: [] };
  const state = { peer: 'p', approval: { confirmed: true } };
  const drafts = createMessageDrafts({ db });
  const commands = bindMessageDraftTools({
    messaging: {
      drafts,
      target: () => ({ name: 'Telegram', account: 'fixture_bot', peer: { id: state.peer, chatId: '3' }, attaches: true }),
      send: async ({ text }) => { log.texts.push(text); if (sendResult instanceof Error) throw sendResult; return sendResult; },
      attach: async () => ({ kind: 'delivered', messageId: '2' }),
      receipt: () => ({ state: 'unavailable' }),
    },
    files: { item: () => undefined, granted: () => [], read: async () => undefined },
    approveSend: async ({ request }) => {
      log.cards.push(request.arguments);
      onApprove?.(drafts);
      return state.approval;
    },
    approveFileSend: async () => ({ confirmed: true }),
    externalWritesAllowed: () => true,
  });
  const context = { run: { id: 'run' }, principal: { id: 'desktop-operator' }, signal: new AbortController().signal };
  const caller = { actor: 'agent', kind: 'agent', tool: { context } };
  const run = async (id, input) => (await commands.find((entry) => entry.info.id === `messaging.draft.${id}`).prepare(input, caller).apply()).output;
  const create = () => run('create', { channel: 'telegram', text: 'Running late' });
  return { db, log, state, run, create };
}

test('saving, editing and cancelling send nothing, and a stale revision is refused', async () => {
  const { log, run, create } = fixture();
  const draft = await create();
  const edited = await run('edit', { id: draft.id, revision: 1, text: 'Ten minutes late' });
  assert.equal(edited.revision, 2);
  await assert.rejects(run('edit', { id: draft.id, revision: 1, text: 'Old' }), /changed/u);
  await assert.rejects(run('send', { id: draft.id, revision: 1 }), /Nothing was sent/u);
  assert.equal((await run('cancel', { id: draft.id, revision: 2 })).state, 'cancelled');
  const { drafts } = await run('list', {});
  assert.deepEqual(drafts.map(({ id, revision, text, state }) => ({ id, revision, text, state })),
    [{ id: draft.id, revision: 3, text: 'Ten minutes late', state: 'cancelled' }]);
  assert.deepEqual([log.cards, log.texts], [[], []]);
});

test('the card names the draft revision and that revision is sent only once', async () => {
  const { log, run, create } = fixture();
  const { id } = await create();
  const result = await run('send', { id, revision: 1 });
  assert.equal(log.cards[0].draft, id);
  assert.equal(log.cards[0].revision, 1);
  assert.equal(log.cards[0].text, 'Running late');
  assert.deepEqual(result.draft, { id, state: 'sent' });
  assert.equal((await run('get', { id })).state, 'sent');
  await assert.rejects(run('send', { id, revision: 1 }), /Nothing was sent/u);
  assert.deepEqual(log.texts, ['Running late']);
});

test('a declined card, an edit during review or a new recipient sends nothing', async () => {
  const declined = fixture();
  declined.state.approval = { confirmed: false, result: { reason: 'declined' } };
  const first = await declined.create();
  assert.equal((await declined.run('send', { id: first.id, revision: 1 })).status, 'declined');
  assert.equal((await declined.run('get', { id: first.id })).state, 'draft');

  const edited = fixture({ onApprove: (drafts) => {
    const [draft] = drafts.list();
    drafts.edit({ id: draft.id, revision: draft.revision, pairingId: 'p', text: 'Changed', files: [] });
  } });
  const second = await edited.create();
  assert.equal((await edited.run('send', { id: second.id, revision: 1 })).status, 'not_sent');

  const moved = fixture();
  const third = await moved.create();
  moved.state.peer = 'other';
  await assert.rejects(moved.run('send', { id: third.id, revision: 1 }), /recipient changed/u);
  assert.deepEqual([declined.log.texts, edited.log.texts, moved.log.texts], [[], [], []]);
});

test('a review that ends without a decision leaves the draft unsent', async () => {
  const { state, log, run, create } = fixture();
  state.approval = { confirmed: false };
  const { id } = await create();
  assert.equal((await run('send', { id, revision: 1 })).status, 'not_sent');
  assert.equal((await run('get', { id })).state, 'draft');
  assert.deepEqual(log.texts, []);
});

test('an unconfirmed send stays unknown and cannot be sent or brought back', async () => {
  for (const sendResult of [{ status: 'unknown' }, new Error('connection lost')]) {
    const { log, run, create } = fixture({ sendResult });
    const { id } = await create();
    const sending = run('send', { id, revision: 1 });
    if (sendResult instanceof Error) await assert.rejects(sending, sendResult);
    else assert.deepEqual(await sending, { status: 'unknown', draft: { id, state: 'unknown' } });
    assert.equal((await run('get', { id })).state, 'unknown');
    await assert.rejects(run('send', { id, revision: 1 }), /Nothing was sent/u);
    await run('cancel', { id, revision: 1 });
    await assert.rejects(run('edit', { id, revision: 2, text: 'Again' }), /changed/u);
    assert.equal(log.texts.length, 1);
  }
});

test('a send left open when the app stopped is unknown at the next start', async () => {
  const { db, run, create } = fixture();
  const { id } = await create();
  db.prepare("UPDATE message_drafts SET state = 'sending'").run();
  createMessageDrafts({ db });
  assert.equal((await run('get', { id })).state, 'unknown');
  await run('cancel', { id, revision: 1 });
  await assert.rejects(run('edit', { id, revision: 2, text: 'Again' }), /changed/u);
  assert.equal((await run('get', { id })).text, 'Running late');
});
