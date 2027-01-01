import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createFixture } from './fixture.mjs';

let fixture;
before(async () => { fixture = await createFixture(); });
after(async () => { await fixture?.close(); });

async function expectConflict(toolId, input) {
  await fixture.turn(async ({ call }) => {
    await assert.rejects(call('execute_delegated_tool', { toolId, input }), /changed.*(?:reload|refresh|latest|current)/iu);
  });
}

for (const [prefix, kind] of [['doc', 'Document'], ['sheet', 'Spreadsheet']]) {
  test(prefix + ' asks for a fresh revision after a concurrent rename', async () => {
    const request = (command) => fixture.page.evaluate((command) =>
      window.difm.views.request({ type: 'office', command }), command);
    await request({ type: 'create', kind, title: 'Draft ' + prefix, quickNote: false });
    const list = () => request({ type: 'list', kind, search: '' });
    const { id, revision } = (await list()).find((item) => item.title === 'Draft ' + prefix);
    await request({ type: 'rename', id, revision, title: 'Revised ' + prefix });
    await expectConflict(prefix + '.rename', { officeId: id, revision, title: 'Old proposal' });
    await expectConflict(prefix + '.duplicate', { officeId: id, revision });
    assert.equal((await list()).find((item) => item.id === id).title, 'Revised ' + prefix);
  });
}

test('editing a stale sticky explains how to recover', async () => {
  const invoke = (id, input) => fixture.page.evaluate((call) => window.difm.commands.invoke(call), { id, input });
  const { id, revision } = await invoke('stickies.create', { text: 'Review parcel' });
  await invoke('stickies.update', { id, revision, text: 'Reviewed' });
  await expectConflict('stickies.update', { id, revision, text: 'Pending' });
  assert.equal((await invoke('stickies.list', { id })).items[0].text, 'Reviewed');
});

test('renaming a stale slide deck explains how to recover', async () => {
  const request = (input) => fixture.page.evaluate((value) => window.difm.decks.request(value), input);
  const { id, revision } = await request({ type: 'create', title: 'Draft deck' });
  await request({ type: 'rename', id, revision, title: 'Latest deck' });
  await expectConflict('deck.rename', { id, revision, title: 'Old title' });
  assert.equal((await request({ type: 'get', id })).title, 'Latest deck');
});

test('a stale note append asks for the current revision and preserves the saved text', async () => {
  const execute = (toolId, input) => fixture.turn(({ call }) => call('execute_delegated_tool', { toolId, input }));
  const { id, revision } = await execute('note.create', { title: 'Preview', body: 'Start' });
  await execute('note.append', { id, revision, markdown: 'Saved' });
  await expectConflict('note.append', { id, revision, markdown: 'Old proposal' });
  assert.equal((await execute('note.get', { id })).body, 'Start\n\nSaved');
});
