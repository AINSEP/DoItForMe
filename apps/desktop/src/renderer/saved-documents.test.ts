import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import * as React from 'react';
import { bindEmbeddedEditors } from '../../../../features/views-design/src/adapters/views/embedded.ts';
import { openEditorDom, type EditorElement } from './editor-test-dom.ts';
import { savedReport, savedReportLibraryId } from './saved-documents.fixture.ts';

const address = { id: 'item' };
const content = (html: string) => JSON.stringify({ kind: 'Document', html });
const older = '<p>Earlier made-up text</p>';

/** The rows today's code leaves behind: one saved edit, then a suggestion that still waits for review. */
function savedRows(test: TestContext, pending: number) {
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  const unused = () => assert.fail('Unexpected port call');
  const editors = bindEmbeddedEditors({
    db, changed: () => {}, store: { get: unused, list: unused },
    files: { read: unused, validateDocx: unused },
    requireLibraryItem: unused, findLibraryItem: unused,
    officeDocuments: { openWorkbook: unused, emptyWorksheet: unused, originalWorkbook: unused },
    notes: { get: unused, update: unused, changed: unused, text: unused, image: unused },
    bindOfficeCatalog: () => ({
      block: () => ({ key: 'item', title: 'Report', component: 'Document' }),
      ensure: unused, get: unused, find: unused, touch: () => {}, request: unused, createDocument: unused,
    }),
  });
  db.prepare('INSERT INTO embedded_editors VALUES (?, ?, 3, ?, NULL)').run('item', content(savedReport), pending);
  const log = db.prepare('INSERT INTO embedded_editor_log (key, revision, label, before, before_pending) VALUES (?, ?, ?, ?, 0)');
  log.run('item', 2, 'doc.edit', content(older));
  log.run('item', 3, pending ? 'AI · doc.edit' : 'doc.edit', content(older));
  const rows = () => [db.prepare('SELECT * FROM embedded_editors').all(), db.prepare('SELECT * FROM embedded_editor_log ORDER BY seq').all()];
  const changes = () => db.prepare('SELECT total_changes() AS total').get()!['total'];
  return { editors, rows, changes };
}

type Handle = { read(): { html: string; revision: number } };

async function mount(test: TestContext, html: string, readOnly = false) {
  const { document, root } = await openEditorDom(test);
  const { WordProcessor } = await import('@difm/editor');
  const handle = React.createRef<Handle>();
  const changed = test.mock.fn((_html: string) => {});
  await React.act(async () => root.render(React.createElement(WordProcessor, {
    html, readOnly, label: 'Report', Glyph: () => null, handle: handle as never, onChange: changed, onSelection: () => {},
    allowLocalLink: (href: string) => href.startsWith('#/library/'),
    imageSource: { images: [], resolve: async () => undefined },
  })));
  const editor = () => document.querySelector<EditorElement>('.tiptap')!.editor!;
  return { document, handle, changed, editor };
}

it('opens a saved document without changing it, and saving it unchanged writes nothing', async (test) => {
  const saved = savedRows(test, 0);
  const before = saved.rows();
  const written = saved.changes();
  const { snapshot } = await saved.editors.open(address);
  assert.ok(snapshot.kind === 'Document');
  assert.equal(snapshot.html, savedReport);
  const screen = await mount(test, snapshot.html);
  assert.equal(screen.changed.mock.callCount(), 0);
  const next = await saved.editors.execute({ address, revision: 3, patch: { op: 'doc.edit', html: screen.handle.current!.read().html } });
  assert.ok(next.kind === 'Document');
  assert.equal(next.html, savedReport);
  assert.equal(next.revision, 3);
  assert.equal(saved.changes(), written);
  assert.deepEqual(saved.rows(), before);
});

it('keeps everything saved before when an edit is saved through the editor, and undo restores the exact bytes', async (test) => {
  const saved = savedRows(test, 0);
  const history = saved.rows()[1]!;
  const screen = await mount(test, savedReport);
  await React.act(async () => { screen.editor().commands.insertContentAt(screen.editor().state.doc.content.size, '<p>Added later</p>'); });
  const edited = await saved.editors.execute({ address, revision: 3, patch: { op: 'doc.edit', html: screen.handle.current!.read().html } });
  assert.ok(edited.kind === 'Document');
  const kept = savedReport.replace(/<p><\/p>$/u, '');
  assert.ok(edited.html.startsWith(kept), edited.html);
  assert.ok(edited.html.includes('<p>Added later</p>'));
  for (const part of ['data-page-size="a4" data-page-margin="wide" data-orientation="landscape"', 'data-page-region="header">Made-up garden club',
    'data-page-region="footer">Page footer', `data-library-image="library-image:${savedReportLibraryId}" aria-label="Plot map"`,
    'src="data:image/png;base64,', 'data-checked="true"', 'colspan="2"', 'href="mailto:club@example.com"']) assert.ok(edited.html.includes(part), part);
  assert.deepEqual(saved.rows()[1]!.slice(0, 2), history);
  const undone = await saved.editors.execute({ address, revision: edited.revision, patch: { op: 'undo' } });
  assert.equal(undone.kind === 'Document' && undone.html, savedReport);
});

it('shows a pending suggestion read-only, keeps it and its accepted text, and accepts it unchanged', async (test) => {
  const saved = savedRows(test, 1);
  const before = saved.rows();
  const { snapshot, state } = await saved.editors.open(address);
  assert.ok(snapshot.kind === 'Document');
  assert.equal(snapshot.pending, 1);
  assert.equal(snapshot.latestEdit, 'AI · doc.edit');
  const screen = await mount(test, snapshot.html, true);
  assert.equal(screen.changed.mock.callCount(), 0);
  assert.deepEqual(saved.rows(), before);
  assert.equal(state.content.kind === 'Document' && state.content.html, savedReport);
  const accepted = await saved.editors.execute({ address, revision: 3, patch: { op: 'accept' } });
  assert.equal(accepted.pending, 0);
  assert.equal(accepted.kind === 'Document' && accepted.html, savedReport);
});
