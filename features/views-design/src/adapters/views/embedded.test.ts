import assert from 'node:assert/strict';
import { it } from 'node:test';
import { constants, DatabaseSync } from 'node:sqlite';
import type { LibraryItem, WorkbookContent } from '@difm/contracts';
import { bindEditorStore } from './embedded-store.ts';
import { bindEmbeddedEditors } from './embedded.ts';
import { exportDocument } from './embedded-exports.ts';
import { htmlRoot, patchDocument } from './embedded-documents.ts';

const special = `A & <B> "C" 'D'`;
const textEntities = `A &amp; &lt;B&gt; "C" 'D'`;

it('embedded editor saves original HTML entity bytes for library image labels', async (test) => {
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  const unused = () => assert.fail('Unexpected port call');
  const item: LibraryItem = {
    id: 'image', kind: 'image', name: special, mime: 'image/png', size: 1,
    sha256: '', tags: [], source: 'test', created: '', shared: false,
  };
  const editors = bindEmbeddedEditors({
    db, changed: () => {}, store: { get: unused, list: unused },
    files: { read: unused, validateDocx: unused },
    requireLibraryItem: () => item, findLibraryItem: unused,
    officeDocuments: { openWorkbook: unused, emptyWorksheet: unused, originalWorkbook: unused },
    notes: { get: unused, update: unused, changed: unused, text: unused, image: unused },
    bindOfficeCatalog: () => ({
      block: () => ({ key: 'image', title: 'Image', reference: 'LIB:image', component: 'Document' }),
      ensure: unused, get: unused, find: unused, touch: unused, request: unused, createDocument: unused,
    }),
  });
  const { state } = await editors.open({ id: 'image' });
  const expected = { kind: 'Document', html: `<p><span data-library-image="library-image:image" aria-label="A &amp; &lt;B&gt; &quot;C&quot; 'D'"></span></p>` };
  assert.deepEqual(state.content, expected);
  assert.equal(db.prepare('SELECT content FROM embedded_editors').get()?.content, JSON.stringify(expected));
});

it('embedded HTML export preserves its title entity bytes', async () => {
  const { bytes } = await exportDocument('<p>Body</p>', special, 'html', async () => undefined);
  assert.equal(new TextDecoder().decode(bytes),
    '<!doctype html><meta charset="utf-8"><title>' + textEntities + '</title><style>' +
    '[data-page-break]{break-after:page}[data-columns="2"]{columns:2}[data-columns="3"]{columns:3}' +
    '[data-paragraph-style="title"]{font-size:2em;font-weight:bold}[data-paragraph-style="subtitle"]{font-size:1.35em}' +
    '</style><p>Body</p>');
});

it('puts a fetched image at the top, after a section, or at the end', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgo=';
  const html = '<h1>Plan</h1><p>One</p><h1>Notes</h1><p>Two</p>';
  const unused = async () => assert.fail('Unexpected port call');
  const insert = async (afterSection?: number) => (await patchDocument({ kind: 'Document', html },
    { op: 'doc.insert_image', image, afterSection }, unused)).html;
  const tag = `<img src="${image}" alt="Image"`;
  assert.ok((await insert(0)).startsWith(tag));
  assert.ok((await insert(1)).includes(`<p>One</p>${tag}`));
  assert.ok((await insert()).includes(`<p>Two</p>${tag}`));
});

it('keeps formatting, the table and the picture when correcting text in a formatted section', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgo=';
  const html = '<h1>Resumen</h1>' +
    '<p style="text-align: center"><span style="font-family: Georgia; color: #ff0000">Versión anterior</span></p>' +
    '<table><tbody><tr><td><p>Información</p></td></tr></tbody></table>' +
    `<img src="${image}" alt="Gráfico">` +
    '<h1>Notas</h1><p>Sin cambios</p>';
  const unused = async () => assert.fail('Unexpected port call');
  const content = { kind: 'Document' as const, html };
  const baseline = htmlRoot((await patchDocument(content, { op: 'doc.edit', html }, unused)).html);
  const patched = await patchDocument(content, {
    op: 'doc.replace_text', find: 'Versión anterior', replace: 'Versión corregida',
  }, unused);
  const document = htmlRoot(patched.html);
  assert.equal(document.querySelector('p span')?.textContent, 'Versión corregida');
  assert.equal(document.querySelector<HTMLElement>('p')?.style.textAlign, 'center');
  assert.equal(document.querySelector<HTMLElement>('p span')?.style.fontFamily, 'Georgia');
  assert.equal(document.querySelector<HTMLElement>('p span')?.style.color, 'rgb(255, 0, 0)');
  assert.equal(document.querySelector('img')?.getAttribute('src'), image);
  assert.equal(document.querySelector('img')?.getAttribute('alt'), 'Gráfico');
  assert.equal(document.querySelector('td')?.textContent, 'Información');

  const replaced = await patchDocument(content, {
    op: 'doc.replace_section', section: 2, markdown: 'Notas revisadas',
  }, unused);
  const sections = htmlRoot(replaced.html);
  assert.deepEqual(Array.from(sections.children).slice(0, 4).map((block) => block.outerHTML),
    Array.from(baseline.children).slice(0, 4).map((block) => block.outerHTML));
  assert.equal(sections.lastElementChild?.textContent, 'Notas revisadas');
});

for (const [rewrite, markdown] of [
  ['omitting', 'Versión revisada'],
  ['repeating', 'Versión revisada\n\n| Datos |\n| --- |\n| Información |'],
] as const) {
  it(`keeps formatting and the picture when rewriting a section and ${rewrite} its table`, async () => {
    const image = 'data:image/png;base64,iVBORw0KGgo=';
    const html = '<h1>Resumen</h1>' +
      '<p style="text-align:center"><span style="font-family:Georgia;color:#ff0000">Versión anterior</span></p>' +
      '<table><thead><tr><th>Datos</th></tr></thead><tbody><tr><td>Información</td></tr></tbody></table>' +
      `<img src="${image}" alt="Gráfico">` +
      '<h1>Notas</h1><p>Sin cambios</p>';
    const patched = await patchDocument({ kind: 'Document', html }, {
      op: 'doc.replace_section', section: 1,
      markdown,
    }, async () => assert.fail('Unexpected port call'));
    const document = htmlRoot(patched.html);
    const paragraph = document.querySelector<HTMLElement>('p');
    assert.ok(paragraph);
    const formatted = paragraph.querySelector<HTMLElement>('span');
    assert.ok(formatted);
    assert.equal(formatted.textContent, 'Versión revisada');
    assert.equal(paragraph.style.textAlign, 'center');
    assert.equal(formatted.style.fontFamily, 'Georgia');
    assert.equal(formatted.style.color, 'rgb(255, 0, 0)');
    assert.equal(document.querySelectorAll('table').length, 1);
    assert.equal(document.querySelector('th')?.textContent?.trim(), 'Datos');
    assert.equal(document.querySelector('td')?.textContent?.trim(), 'Información');
    assert.equal(document.querySelector('img')?.getAttribute('src'), image);
    assert.equal(document.querySelector('img')?.getAttribute('alt'), 'Gráfico');
    assert.equal(document.lastElementChild?.textContent, 'Sin cambios');
  });
}

it('changing the font keeps the size and colour on one span, which is all the editor can hold', async () => {
  const unused = async () => assert.fail('Unexpected port call');
  const html = '<p><span style="font-family: Arial; font-size: 18pt; color: #ff0000">Big red</span> plain</p>';
  const patched = (await patchDocument({ kind: 'Document', html }, { op: 'doc.format', font: 'Georgia' }, unused)).html;
  const paragraph = htmlRoot(patched).querySelector('p')!;
  assert.equal(paragraph.querySelector('span span'), null);
  const [styled, plain, ...rest] = Array.from(paragraph.querySelectorAll('span'));
  assert.equal(rest.length, 0);
  assert.equal(styled!.textContent, 'Big red');
  assert.equal(styled!.style.fontFamily, 'Georgia');
  assert.equal(styled!.style.fontSize, '18pt');
  assert.ok(styled!.style.color);
  assert.equal(plain!.style.fontFamily, 'Georgia');
});

it('names an export of an imported file with one extension', async (test) => {
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  const unused = () => assert.fail('Unexpected port call');
  let title = '';
  const editors = bindEmbeddedEditors({
    db, changed: () => {}, store: { get: unused, list: unused },
    files: { read: unused, validateDocx: unused },
    requireLibraryItem: unused, findLibraryItem: unused,
    officeDocuments: { openWorkbook: unused, emptyWorksheet: unused, originalWorkbook: unused },
    notes: { get: unused, update: unused, changed: unused, text: unused, image: unused },
    bindOfficeCatalog: () => ({
      block: () => ({ key: 'report', title, component: 'Document' }),
      ensure: unused, get: unused, find: unused, touch: () => {}, request: unused, createDocument: unused,
    }),
  });
  const { state } = await editors.open({ id: 'report' });
  const names = { 'name.docx': 'name', 'Report.PDF': 'Report', 'plan.md.docx': 'plan', 'v1.2 plan': 'v1.2 plan',
    'Budget.final.docx': 'Budget.final', '.docx': '.docx' };
  for (const [given, stem] of Object.entries(names)) {
    title = given;
    for (const format of ['docx', 'md'] as const) {
      const { file } = await editors.exportFile({ id: 'report', revision: state.revision, format });
      assert.equal(file.name, `${stem}.${format}`, given);
    }
  }
});

it('workbook open avoids parsing its own insert and reopening skips undo payloads', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const store = bindEditorStore(db, () => {});
  const cells = Array.from({ length: 200_000 }, (_, i) => ({ row: Math.floor(i / 10), column: i % 10, value: i }));
  const content: WorkbookContent = { kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx',
    worksheets: [{ name: 'Data', rows: 20_000, columns: 10, cells }] } };
  const parse = t.mock.method(JSON, 'parse');
  const state = store.open('data', content, null);
  const initialParses = parse.mock.callCount();
  const next = { ...content, workbook: { ...content.workbook, worksheets: [] } };
  store.commit({ key: 'data', state, next, pending: 0, label: 'Edit' });
  let undoReads = 0;
  db.setAuthorizer((action, table, column) => {
    if (action === constants.SQLITE_READ && table === 'embedded_editor_log' && column === 'before') undoReads++;
    return constants.SQLITE_OK;
  });
  const reopened = store.get('data')!;
  const snapshot = store.snapshot('data', 'Data', reopened);
  assert.deepEqual({ initialParses, undoReads }, { initialParses: 0, undoReads: 0 });
  assert.equal(snapshot.latestEdit, 'Edit');
  assert.equal(snapshot.canUndo, true);
  assert.equal(store.latest('data')?.before, state.text);
  assert.deepEqual(store.open('data', content, null), reopened);
});
