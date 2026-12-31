import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { act, createElement } from 'react';
import { createTrashService } from '@difm/admin/adapters';
import { Trash, useTrashActions, useTrashData } from '@difm/admin/react';
import { MessagingSettings, useMessagingList, useMessaging } from '@difm/messaging-notify/react';
import { mount, ui } from '../src/renderer/workflow-fixture.mjs';

function bin(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec("CREATE TABLE drafts(id TEXT PRIMARY KEY, title TEXT); INSERT INTO drafts VALUES ('a','Map'),('b','Route')");
  const find = db.prepare("SELECT title, 'Note' as kind FROM drafts WHERE id=?");
  let now = Date.UTC(2025, 0, 1, 23);
  let locked = true;
  const trash = createTrashService({ db, retention: () => 7, changed() {}, now: () => now });
  trash.register('notes', { db, details: (id) => find.get(id), ownerOnlyRestore: true,
    purge({ recordId }) {
      db.prepare('DELETE FROM drafts WHERE id=?').run(recordId);
      if (locked && recordId === 'b') throw new Error('Draft is locked');
    } });
  const move = (...ids) => trash.move('notes', ids, { actor: 'user' });
  return { trash, move, find, unlock() { locked = false; }, advance(ms) { now += ms; } };
}

test('a stale item rolls back the entire move and a repeated request creates one Trash entry', (t) => {
  const { move, trash } = bin(t);
  assert.throws(() => move('a', 'missing'), /unavailable/u);
  assert.deepEqual(trash.list(), []);
  move('a', 'a');
  move('a');
  assert.equal(trash.list().length, 1);
  const id = trash.idFor('notes', 'a');
  assert.equal(trash.restore([id], 'agent').failed[0].id, id);
  assert.deepEqual(trash.restore([id]).completed, [id]);
  assert.equal(trash.audit(id).recordId, 'a');
  assert.deepEqual(trash.list(), []);
});

test('calendar filters use local midnight while automatic removal waits seven whole days', (t) => {
  const { trash, move, advance } = bin(t);
  move('a');
  advance(2 * 3600000);
  move('b');
  const filter = { timeZone: 'UTC', deletedDay: 'yesterday' };
  assert.deepEqual(trash.list(filter).map(({ title }) => title), ['Map']);
  assert.deepEqual(trash.list({ ...filter, timeZone: 'America/New_York' }), []);
  assert.equal(trash.list({ query: ' ROUTE ', kind: 'note' }).length, 1);
  advance(166 * 3600000 - 1);
  assert.deepEqual(trash.due(), []);
  advance(1);
  assert.deepEqual(trash.due(), [trash.idFor('notes', 'a')]);
});

test('permanent deletion rolls back only the failed record and the person can retry it', (t) => {
  const { trash, move, find, unlock } = bin(t);
  move('a', 'b');
  const a = trash.idFor('notes', 'a');
  const b = trash.idFor('notes', 'b');
  assert.deepEqual(trash.purge([a, b, b]), { completed: [a], failed: [{ id: b, message: 'Draft is locked' }] });
  assert.equal(find.get('a'), undefined);
  assert.equal(find.get('b').title, 'Route');
  assert.deepEqual(trash.list().map(({ id }) => id), [b]);
  unlock();
  assert.deepEqual(trash.purge([b]).completed, [b]);
  assert.equal(find.get('b'), undefined);
});

const display = {
  ...ui, useFormats: () => ({ t: ui.useT(), number: String, date: String }),
  PageHeading: ({ title }) => title, EmptyState: ({ title }) => title,
  Button: ({ children, disabled, onPress }) => createElement('button', { disabled, onClick: onPress }, children),
};

async function screen(t) {
  const { trash, move } = bin(t);
  move('a');
  let refresh;
  const bridge = {
    readItems: async () => trash.list(), readRetention: async () => 7,
    onChanged({ listener }) { refresh = listener; },
    runPurge: async ({ ids }) => trash.purge(ids), runRestore: async ({ ids }) => trash.restore(ids),
  };
  const view = await mount(t, Trash, { bridge, ui: display, useData: useTrashData, useActions: useTrashActions });
  return { ...view, trash, bridge, add: () => act(async () => { move('b'); refresh(); }) };
}

test('cancelling Empty Trash preserves everything and confirming leaves newly arrived items alone', async (t) => {
  const { click, main, add, trash } = await screen(t);
  await click('Empty Trash');
  await click('Cancel');
  assert.equal(trash.list().length, 1);
  await click('Empty Trash');
  await add();
  const confirm = [...main.querySelectorAll('button')].findLast((el) => el.textContent === 'Delete permanently');
  await act(async () => confirm.click());
  assert.deepEqual(trash.list().map(({ title }) => title), ['Route']);
  assert.match(main.textContent, /Permanently deleted 1 item/u);
});

test('partial restoration leaves the failed row selected for retry and shows its title', async (t) => {
  const { click, main, add, bridge, trash } = await screen(t);
  await add();
  await act(async () => main.querySelector('[aria-label="Select all items"]').click());
  const restore = bridge.runRestore;
  bridge.runRestore = async () => ({ ...trash.restore([trash.idFor('notes', 'a')]),
    failed: [{ id: trash.idFor('notes', 'b'), message: 'Try again' }] });
  await click('Restore');
  assert.match(main.querySelector('[role=alert]').textContent, /Route — Try again/u);
  assert.equal(main.querySelector('[aria-label="Select Route"]').checked, true);
  bridge.runRestore = restore;
  await click('Restore');
  assert.match(main.textContent, /Trash is empty/u);
});

test('retrying a failed channel list distinguishes no installed channels from a settings failure', async (t) => {
  let attempts = 0;
  const bridge = { async list() {
    attempts++;
    if (attempts === 1) throw new Error('Unavailable');
    return [];
  } };
  const { click, main } = await mount(t, MessagingSettings, { bridge, ui: { ...ui, useMessagingList } });
  await click('Retry');
  assert.match(main.textContent, /Enable a channel plugin/u);
  assert.equal(attempts, 2);
});

test('a delayed status read cannot replace the newly configured messaging account', async (t) => {
  const delayed = Promise.withResolvers();
  const bridge = { status: () => delayed.promise, configure: async () => ({ account: { label: 'New' } }) };
  let controls;
  function Settings() {
    controls = useMessaging({ bridge, id: 'fixture' });
    return controls.status?.account?.label;
  }
  const { main } = await mount(t, Settings, {});
  await act(async () => controls.run({ action: 'connect', credential: 'synthetic' }));
  await act(async () => delayed.resolve({ account: { label: 'Old' } }));
  assert.equal(main.textContent, 'New');
  assert.equal(controls.busy, false);
});
