import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { registerActivityHistory } from '@difm/admin/tools';
import { CommandRefusal, type Approval } from '@difm/commands';
import { stickyTextLimit, todoTypeId, type Note, type NotePage, type StickyNote } from '@difm/contracts';
import { NOTES_CHANNELS } from '../contracts/notes.ts';
import { agentTurn, openNotesHost, userTurn } from './testing/notes-host.ts';

type Options = Parameters<typeof openNotesHost>[1];

async function host(t: TestContext, options?: Options) {
  const opened = await openNotesHost(':memory:', options);
  t.after(() => opened.db.close());
  const run = <T>(id: string, input: unknown, caller = userTurn()) => opened.registry.invoke(id, input, caller) as Promise<T>;
  const note = (title: string, extra: object = {}) => run<Note>('note.create', { title, body: title, ...extra });
  const sticky = (text: string) => run<StickyNote>('stickies.create', { text });
  return { ...opened, run, note, sticky };
}
const missing = '00000000-0000-4000-8000-0000000000ff';

test('note.list, note.search and backlinks stop at 50 and say when there are more', async (t) => {
  const { run, note } = await host(t);
  const target = await note('Target');
  for (let index = 0; index < 50; index++) await note(`Walnut ${index}`, { links: [{ kind: 'note', id: target.id }] });
  assert.equal((await run<NotePage>('note.list', { query: 'walnut' })).truncated, false);
  await note('Walnut extra', { links: [{ kind: 'note', id: target.id }] });
  for (const [id, caller] of [['note.list', userTurn()], ['note.list', agentTurn()]] as const) {
    const page = await run<NotePage>(id, { query: 'walnut' }, caller);
    assert.deepEqual([page.notes.length, page.truncated], [50, true]);
  }
  assert.equal((await run<Note[]>('note.backlinks', { kind: 'note', id: target.id })).length, 50);
});

test('a search uses its first twelve words', async (t) => {
  const { wiring, note } = await host(t);
  const words = 'a b c d e f g h i j k l';
  const saved = await note(words);
  assert.deepEqual(wiring.service.notes.find({ query: `${words} absent` }).notes.map(({ id }) => id), [saved.id]);
});

test('tags and links are folded, searchable and cleared with the note they point at', async (t) => {
  const { wiring: { service: { notes } } } = await host(t);
  const original = notes.create({ title: 'Shopping list', body: 'Oats', tags: ['Groceries', 'groceries'], links: [] });
  const link = { kind: 'note', id: original.id } as const;
  const linked = notes.create({ title: 'Meal plan', body: 'Breakfast', tags: [], links: [link, link] });
  assert.deepEqual(linked.links, [link]);
  assert.deepEqual(notes.get(link).tags, ['groceries']);
  assert.deepEqual(notes.find({ query: 'shop groc' }).notes.map(({ id }) => id), [original.id]);
  assert.throws(() => notes.update({ ...linked, links: [{ kind: 'note', id: linked.id }] }));
  const next = notes.append({ id: original.id, revision: original.revision, markdown: 'Fruit' });
  assert.equal(next.body, 'Oats\n\nFruit');
  assert.throws(() => notes.remove({ id: original.id, revision: original.revision }), /changed or was removed/u);
  notes.remove(next);
  assert.deepEqual(notes.get(linked).links, []);
  assert.throws(() => notes.get(link), /This note is unavailable/u);
});

test('field limits apply to commands and IPC, and append cannot grow a body past them', async (t) => {
  const { run, note, ipc } = await host(t);
  const long = { title: 'x'.repeat(161), body: '', tags: [], links: [] };
  await assert.rejects(run('note.create', long), (error) => error instanceof CommandRefusal && error.code === 'INPUT');
  assert.throws(() => ipc(NOTES_CHANNELS.mutate, { operation: 'create', ...long }));
  const tags = Array.from({ length: 31 }, (_, index) => `t${index}`);
  await assert.rejects(run('note.create', { ...long, title: 'Tags', tags }));
  const full = await note('Full', { body: 'x'.repeat(119_999) });
  await assert.rejects(run('note.append', { id: full.id, revision: full.revision, markdown: 'more' }), /120000/u);
  assert.equal((await run<Note>('note.get', { id: full.id })).revision, full.revision);
});

test('missing and stale records keep their texts, and pinning without a desktop stays unavailable', async (t) => {
  const { run, sticky } = await host(t, { desktop: false });
  await assert.rejects(run('note.get', { id: missing }), { message: 'This note is unavailable.' });
  await assert.rejects(run('stickies.list', { id: missing }), { message: 'This sticky is unavailable.' });
  const saved = await sticky('Keys');
  await assert.rejects(run('stickies.move', { id: saved.id, position: 2 }), { message: 'Choose a position on the Stickies board.' });
  await assert.rejects(run('stickies.update', { id: saved.id, text: 'Late', revision: 9 }),
    { message: 'This note changed or was removed. Reopen it to see the current version.' });
  await assert.rejects(run('stickies.pin', { id: saved.id }), (error) => error instanceof CommandRefusal && error.code === 'UNAVAILABLE');
});

async function withUndo(t: TestContext, approve?: (proposal: Approval) => Promise<boolean>) {
  const opened = await host(t, approve && { approve });
  registerActivityHistory({ now: () => 0, registry: opened.registry, list: async () => ({ rows: [] }), listForChat: async () => ({ rows: [] }), redactTool: (value) => value });
  const undo = (turn: string) => opened.run<{ undone: string[]; skipped: unknown[] }>('undo.apply', {},
    { ...agentTurn(`undo-${turn}`), historyAccess: () => true });
  return { ...opened, undo };
}

test('a note edit can be undone, unless the note changed since', async (t) => {
  const { run, note, undo } = await withUndo(t);
  const saved = await note('First');
  const edit = (turn: string, title: string, revision: number) =>
    run<Note>('note.update', { id: saved.id, revision, title, body: title, tags: [], links: [] }, agentTurn(turn));
  const second = await edit('one', 'Second', saved.revision);
  await undo('one');
  const restored = await run<Note>('note.get', { id: saved.id });
  assert.deepEqual([restored.title, restored.revision], ['First', second.revision + 1]);
  const third = await edit('two', 'Third', restored.revision);
  await run('note.update', { id: saved.id, revision: third.revision, title: 'Owner', body: '', tags: [], links: [] });
  assert.equal((await undo('two')).skipped.length, 1);
  assert.equal((await run<Note>('note.get', { id: saved.id })).title, 'Owner');
});

test('undoing a new note asks before moving it to Trash', async (t) => {
  const asked: string[] = [];
  const { run, trash, undo } = await withUndo(t, async ({ preview }) => { asked.push(preview?.title ?? ''); return false; });
  await run('note.create', { title: 'Made by the assistant', body: '' }, agentTurn('make'));
  await assert.rejects(undo('make'));
  assert.deepEqual(asked, ['Undo and move to Trash?']);
  assert.equal(trash.list().length, 0);
});

test('moving to Trash, restoring and deleting for good each commit with the Trash entry or not at all', async (t) => {
  const { db, trash, run, note, sticky } = await host(t);
  const saved = await sticky('Pinned');
  await run('stickies.pin', { id: saved.id });
  const linked = await note('Linked', { links: [{ kind: 'note', id: saved.id }] });
  const incoming = () => db.prepare('SELECT count(*) AS total FROM notes_links WHERE note_id=?').get(linked.id)?.['total'];
  const pinned = () => db.prepare("SELECT json_extract(sticky, '$.pinned') AS pinned FROM notes WHERE id=?").get(saved.id)?.['pinned'];

  // A second Trash entry of this kind is refused, so the insert fails after the sticky was unpinned.
  db.exec(`CREATE UNIQUE INDEX one_kind ON trash_items(kind);
    INSERT INTO trash_items (id, collection, record_id, kind, title, deleted_at) VALUES ('blocker', 'other', 'x', 'Sticky', 'x', 0)`);
  await assert.rejects(run('stickies.delete', { id: saved.id }), /UNIQUE/u);
  assert.deepEqual([trash.list().length, pinned()], [0, 1]);
  db.exec("DROP INDEX one_kind; DELETE FROM trash_items WHERE id = 'blocker'");

  await run('stickies.delete', { id: saved.id });
  const [entry] = trash.list();
  assert.deepEqual([entry?.kind, pinned()], ['Sticky', 0]);
  // A row that still references the note blocks its deletion, after the incoming links were cleared.
  db.exec('CREATE TABLE holds (note_id TEXT REFERENCES notes(id))');
  db.prepare('INSERT INTO holds VALUES (?)').run(saved.id);
  assert.equal(trash.purge([entry!.id]).failed.length, 1);
  assert.deepEqual([trash.list().length, incoming()], [1, 1]);
  db.exec('DELETE FROM holds');

  assert.equal(trash.restore([entry!.id]).failed.length, 0);
  assert.equal((await run<{ total: number }>('stickies.list', {})).total, 1);
  await run('stickies.delete', { id: saved.id });
  trash.purge([trash.list()[0]!.id]);
  assert.deepEqual([trash.list().length, incoming()], [0, 0]);
});

test('a sticky becomes a To-do with shortened text, keeping the link limit', async (t) => {
  const { db, tasks, run, sticky } = await host(t);
  const saved = await sticky('Plan the move');
  db.prepare('UPDATE notes SET body=? WHERE id=?').run(`Plan the move\n${'x'.repeat(stickyTextLimit)}`, saved.id);
  const { id, noteId } = await run<{ id: string; noteId: string }>('stickies.to_todo', { id: saved.id });
  const { task } = tasks.detail({ id });
  assert.deepEqual([task.typeId, task.title, String(task.fields['notes']).length], [todoTypeId, 'Plan the move', stickyTextLimit]);
  assert.deepEqual((await run<Note>('note.get', { id: noteId })).links.map((link) => ({ ...link })), [{ kind: 'task', id }]);

  const full = await sticky('Already linked');
  const link = db.prepare("INSERT INTO notes_links(note_id, kind, target_id) VALUES (?, 'pdf', ?)");
  for (let index = 0; index < 40; index++) link.run(full.id, `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);
  await run('stickies.to_todo', { id: full.id });
  const kept = (await run<Note>('note.get', { id: full.id })).links;
  assert.deepEqual([kept.length, kept.some(({ kind }) => kind === 'task')], [40, false]);
});

test('sticky text longer than 4,000 characters is refused with a clear message', async (t) => {
  const { run, sticky } = await host(t);
  const long = 'x'.repeat(stickyTextLimit + 1);
  const saved = await sticky('Short');
  const clear = /Sticky text can be at most 4,000 characters/u;
  await assert.rejects(run('stickies.create', { text: long }), clear);
  await assert.rejects(run('stickies.update', { id: saved.id, text: long, revision: saved.revision }), clear);
  assert.equal((await run<{ items: StickyNote[] }>('stickies.list', {})).items[0]?.text, 'Short');
});
