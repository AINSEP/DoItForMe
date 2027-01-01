import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createFixture } from './fixture.mjs';

function reminder(name) {
  return { name, enabled: false, catchUp: false, limits: { timeMs: 120_000, tokens: 10_000, costMicros: 0 },
    job: { kind: 'agent', handler: 'run-prompt', input: { engine: 'claude', prompt: 'Review the packing list' } },
    timing: { kind: 'once', at: Date.now() + 86_400_000 }, timezone: 'UTC' };
}

async function prepareBrief(ask, db, title) {
  const doc = await ask('Draft a packing list', 'doc.create', { title, markdown: 'Pack twelve lamps.' });
  const book = await ask('Track costs', 'sheet.create', { title });
  const { revision } = db.prepare('SELECT e.revision FROM embedded_editors e JOIN office_items o ON e.key=o.resource WHERE o.id=?').get(book.id);
  await ask('Budget for the lamps', 'sheet.set_range', { officeId: book.id, revision, range: 'A1:B1', values: [['Lamps', 120]] });
  const deck = await ask('Prepare a briefing', 'deck.create', { title, slides: [{ layout: 'title', title, subtitle: 'Twelve lamps', notes: '' }] });
  const { files } = await ask('Export the list', 'doc.export', { officeId: doc.id, format: 'pdf' });
  const file = files[0];
  const { sha256 } = db.prepare('SELECT sha256 FROM library_items WHERE id=?').get(file.libraryId);
  assert.ok(sha256);
  await ask('Import the proof', 'pdf.import', { reference: file.reference });
  return { doc, book, deck };
}

async function checkBrief(ask, { doc, book, deck }, title) {
  const read = await ask('Check packing', 'doc.read', { officeId: doc.id });
  assert.match(JSON.stringify(read), /Pack twelve lamps/u);
  const cells = await ask('Check costs', 'sheet.read_range', { officeId: book.id, sheet: 'Sheet1', range: 'A1:B1' });
  assert.deepEqual(cells.values, [['Lamps', 120]]);
  assert.equal((await ask('Check slides', 'deck.get', { id: deck.id })).slides[0].title, title);
  assert.ok(JSON.stringify(await ask('Find proof', 'pdf.list', { query: title })).includes(title));
}

test('plan a delivery across a tool error, a rename and a reload', async (t) => {
  const fixture = await createFixture(undefined, 'delivery', { withCompanion: false });
  t.after(() => fixture.close());
  const { page } = fixture;
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { readOnly: true, timeout: 5000 });
  t.after(() => db.close());
  const title = 'Studio delivery';
  const thread = await page.evaluate(() => window.difm.chat.history.create());
  const ask = (says, toolId, input = {}) => fixture.turn(({ call }) =>
    call('execute_delegated_tool', { toolId, input }), {}, says, thread.id);
  const task = await ask('Track the pickup', 'task.create', { title });
  const folder = await ask('File the proofs', 'files.folder.create', { name: title });
  const start = '2033-06-13T10:00:00Z';
  const end = '2033-06-13T11:00:00Z';
  const event = await ask('Reserve a slot', 'calendar.create', { title, start, end, timeZone: 'UTC' });
  await assert.rejects(ask('Look up the old task', 'task.get', { id: crypto.randomUUID() }), /DIFM_INPUT.*This task is unavailable.*task.list/u);
  const brief = await prepareBrief(ask, db, title);
  const schedule = await ask('Draft a reminder', 'schedule.create', { input: reminder(title) });
  await ask('Check delivery preferences', 'memory.search', { query: 'delivery' });
  await page.evaluate(({ id, title }) => window.difm.chat.history.rename({ id, title }), { id: thread.id, title });
  await page.reload();
  const chats = await page.evaluate(() => window.difm.chat.history.list());
  assert.equal(chats.find(({ id }) => id === thread.id)?.title, title);
  await checkBrief(ask, brief, title);
  assert.equal((await ask('Check pickup', 'task.get', { id: task.id })).task.title, title);
  assert.ok((await ask('Find folder', 'files.list')).folders.some(({ id }) => id === folder.id));
  assert.ok((await ask('Check slot', 'calendar.read', { start, end, timeZone: 'UTC' })).entries.some(({ eventId }) => eventId === event.eventId));
  assert.ok((await ask('Check reminder', 'schedule.list')).schedules.some(({ id }) => id === schedule.id));
});
