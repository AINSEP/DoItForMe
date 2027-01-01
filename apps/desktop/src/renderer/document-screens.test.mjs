import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement } from 'react';
import { loadPdfsPage } from '@difm/documents/react';
import { loadEmbeddedEditor, loadEmbeddedWorkbook } from '@difm/views-design/react';
import { mount, ui } from './workflow-fixture.mjs';

const snapshot = { title: 'Expenses', kind: 'Spreadsheet', revision: 1, pending: 0, charts: [],
  workbook: { worksheets: [{ name: 'Costs', rows: 2, columns: 2,
    cells: [{ row: 0, column: 0, value: 0 }, { row: 1, column: 1, value: false }] }] } };

async function editor(t, options) {
  const { default: Editor } = await loadEmbeddedEditor();
  const { EmbeddedWorkbook } = await loadEmbeddedWorkbook();
  return mount(t, Editor, { id: 'budget', title: 'Workbook', readOnly: true,
    ui: { ...ui, t: ui.useT(), Glyph: () => null, pageEntity: () => ({}), useFileDrop: () => ({}),
      onNotesChanged() {}, onChanged: () => () => {}, Workbook: EmbeddedWorkbook, ...options } });
}

test('a failed workbook open can retry and a read-only preview distinguishes zero, false and blank cells', async (t) => {
  let count = 0;
  const { main, click } = await editor(t, { open: async () => {
    if (++count === 1) throw new Error('offline');
    return snapshot;
  } });
  assert.ok(main.querySelector('[role=alert]'));
  await click('Retry');
  assert.equal(main.querySelector('[role=alert]'), null);
  assert.deepEqual([...main.querySelectorAll('td')].map((cell) => cell.textContent), ['0', '', '', 'false']);
});

test('a slow initial workbook load cannot overwrite a later revision', async (t) => {
  const old = Promise.withResolvers();
  let refresh;
  let count = 0;
  const { main } = await editor(t, {
    open: async () => ++count === 1 ? old.promise : { ...snapshot, title: 'Current', revision: 2 },
    onChanged(listener) { refresh = listener; return () => {}; },
  });
  await act(async () => refresh());
  await act(async () => old.resolve(snapshot));
  assert.equal(main.querySelector('h3').textContent.trim(), 'Current');
});

async function pdfList(t, list) {
  const { default: PdfsPage } = await loadPdfsPage();
  const shares = [];
  const onChanged = () => () => {};
  const view = await mount(t, PdfsPage, {
    pdf: { list, onChanged }, library: { onChanged },
    ui: { ...ui, useFormats: ui.useI18n, usePageHash: () => '#/pdfs', Glyph: () => null, pageTab: () => ({}),
      PageHeading: ({ title }) => title, TabBar: () => null, TabPanel: ({ children }) => children,
      EmptyState: ({ title }) => createElement('p', null, title), libraryError: () => 'Cannot load PDFs',
      sharePdf: async (input) => shares.push(input), useLibraryAction: () => ({ busy: false, run: ({ work }) => work() }) },
  });
  return { ...view, shares };
}

test('retrying the PDF list shows outstanding fields and shares only the chosen PDF', async (t) => {
  let tries = 0;
  const { main, click, shares } = await pdfList(t, async () => {
    if (++tries === 1) throw new Error('offline');
    return [
      { id: 'a', name: 'Draft.pdf', pages: 1, status: 'draft', signing: { pending: 2, fields: 2 } },
      { id: 'b', name: 'Done.pdf', pages: null, signed: true, status: 'shared', signing: { pending: 0, fields: 0 } },
    ];
  });
  assert.match(main.textContent, /Cannot load PDFs/u);
  await click('Retry');
  assert.match(main.textContent, /2 fields to sign/u);
  assert.match(main.textContent, /Signed copy/u);
  await click('Share Draft.pdf with the assistant');
  await click('Stop sharing Done.pdf with the assistant');
  assert.deepEqual(shares, [{ id: 'a', shared: true }, { id: 'b', shared: false }]);
});
