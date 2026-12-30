import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before } from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createFixture, expectRecordHref, waitForRecordHref } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;
before(async () => { fixture = await createFixture(); });
after(async () => { await fixture?.close(); });

const subject = ({ call }) => ({
  invoke: (command, input) => call('execute_delegated_tool', { toolId: command, input }),
  get: (command, input) => call('execute_delegated_tool', { toolId: command, input }),
});

function sqlite(sql, params = [], mode = 'get') {
  // The Sheets seed write can overlap a brief transaction on the live host connection.
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { readOnly: mode !== 'run', timeout: 5000 });
  try { return db.prepare(sql)[mode](...params); }
  finally { db.close(); }
}

function editor(id) {
  const row = sqlite('SELECT e.content, e.revision, e.pending FROM embedded_editors e JOIN office_items o ON e.key=o.resource WHERE o.id=?', [id]);
  return { ...row, content: JSON.parse(row.content) };
}

const officeRow = (id) => sqlite('SELECT title, revision, trashed, opened FROM office_items WHERE id=?', [id]);
const libraryRow = (id) => sqlite('SELECT name, sha256, mime, source FROM library_items WHERE id=?', [id]);
const libraryBytes = (id) => readFile(join(fixture.host.profile, 'library', libraryRow(id).sha256));
const reference = (id) => 'LIB:' + id;
const refId = (ref) => { assert.match(ref, /^LIB:[a-f0-9-]{36}$/u); return ref.slice(4); };

async function drop(name, mime, bytes, shared = true) {
  return fixture.page.evaluate(async ({ name, mime, bytes, shared }) => {
    const library = window.difm.library;
    const file = new File([new Uint8Array(bytes)], name, { type: mime });
    const dropped = await library.drop({ files: [file] });
    if (dropped.imported !== 1) throw new Error('Could not import ' + name);
    const { items } = await library.request({ type: 'list', filter: { query: name } });
    const { id } = items.find((item) => item.name === name);
    if (shared) await library.request({ type: 'share', id, shared });
    return id;
  }, { name, mime, bytes: [...Buffer.from(bytes)], shared });
}

test('Docs lists, opens, renames, duplicates, and trashes a handoff without touching its backup',
  ['doc.list', 'doc.open', 'doc.rename', 'doc.duplicate', 'doc.trash'],
  () => fixture.turn(async (turn) => {
    const { get, invoke } = subject(turn);
    const original = await invoke('doc.create', { title: 'Studio handoff', markdown: 'Deliver the blue proof.' });
    const decoy = await invoke('doc.create', { title: 'Studio handoff backup', markdown: 'Keep the red proof.' });
    const target = { officeId: original.officeId };
    const intact = officeRow(decoy.officeId);
    const listed = await get('doc.list', { query: 'Studio handoff' });
    assert.deepEqual(new Set(listed.map(({ id }) => id)), new Set([original.officeId, decoy.officeId]));
    const entry = listed.find(({ id }) => id === original.officeId);
    assert.equal(entry.reference, 'OFFICE:' + original.officeId);
    expectRecordHref(fixture, entry.route, '#/office-docs?id=' + original.officeId);
    const opened = await invoke('doc.open', target);
    assert.equal(opened.route, entry.route);
    await waitForRecordHref(fixture, '#/office-docs?id=' + original.officeId);
    assert.ok(officeRow(original.officeId).opened > 0);
    assert.match(JSON.stringify(await get('doc.read', {})), /Deliver the blue proof/u);

    const renamed = await invoke('doc.rename', { ...target, revision: entry.revision, title: 'Studio handoff final' });
    assert.equal(officeRow(original.officeId).title, 'Studio handoff final');
    const copy = await invoke('doc.duplicate', { ...target, revision: renamed.revision });
    assert.notEqual(copy.id, original.officeId);
    assert.equal(officeRow(copy.id).title, 'Studio handoff final (copy)');
    assert.equal(editor(copy.id).content.html, editor(original.officeId).content.html);
    const trashing = invoke('doc.trash', { officeId: copy.id, revision: copy.revision, trashed: true });
    await turn.approve(['Move document to Trash?', 'Studio handoff final (copy)']);
    const trashed = await trashing;
    assert.equal(officeRow(copy.id).trashed, 1);
    assert.deepEqual((await get('doc.list', { query: 'Studio handoff', trash: true })).map(({ id }) => id), [copy.id]);
    assert.equal(officeRow(original.officeId).trashed, 0);
    await invoke('doc.trash', { officeId: copy.id, revision: trashed.revision, trashed: false });
    assert.equal(officeRow(copy.id).trashed, 0);
    assert.deepEqual(officeRow(decoy.officeId), intact);
    assert.match(editor(decoy.officeId).content.html, /Keep the red proof/u);
  }));

test('Docs imports a Library file, edits its exact section and selection, undoes formatting, and exports real Markdown',
  ['doc.import_files', 'doc.replace_section', 'doc.rewrite_selection', 'doc.format', 'doc.insert_image', 'doc.undo', 'office.export'],
  async () => {
    const source = await drop('Proof notes.md', 'text/markdown',
      '## Dispatch\n\nMail the green proof.\n\n## Archive\n\nKeep the red proof.');
    const appendix = await drop('Proof appendix.txt', 'text/plain', 'Packing note: use a rigid envelope.');
    const unchosen = await drop('Proof notes backup.md', 'text/markdown', '# Wrong source\n\nNever mail the backup.');
    const intact = libraryRow(unchosen);
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      const imported = await invoke('doc.import_files', { mode: 'create', sources: [reference(source)] });
      assert.equal(imported.documents.length, 1);
      const [doc] = imported.documents;
      const target = { officeId: doc.id };
      let state = await get('doc.read', target);
      assert.deepEqual(state.sections.map(({ heading }) => heading), ['Dispatch', 'Archive']);
      assert.match(state.text, /Mail the green proof/u);
      assert.doesNotMatch(state.text, /Never mail the backup/u);

      await invoke('doc.import_files', { mode: 'append', sources: [reference(appendix)], target: { ...target, revision: state.revision } });
      state = await get('doc.read', target);
      assert.match(state.text, /Packing note: use a rigid envelope/u);
      let edit = await invoke('doc.replace_section', { ...target, revision: state.revision, section: 1, markdown: 'Ship the green proof.' });
      assert.match(editor(doc.id).content.html, /<h2>Dispatch<\/h2>\s*<p>Ship the green proof\.<\/p>/u);
      assert.doesNotMatch(editor(doc.id).content.html, /Mail the green proof/u);
      assert.match(editor(doc.id).content.html, /Keep the red proof/u);

      const selected = 'Ship the green proof.';
      await fixture.page.evaluate(({ id, revision, selected }) => window.difm.views.request({
        type: 'editorSelection', id, revision, selection: { from: 11, to: 11 + selected.length, text: selected },
      }), { id: doc.id, revision: edit.revision, selected });
      assert.equal((await get('doc.read', target)).selection, selected);
      edit = await invoke('doc.rewrite_selection', { ...target, revision: edit.revision, expected: selected, markdown: 'Courier the green proof.' });
      assert.match(editor(doc.id).content.html, /Courier the green proof/u);
      assert.doesNotMatch(editor(doc.id).content.html, /Ship the green proof/u);

      const beforeImage = editor(doc.id);
      await assert.rejects(invoke('doc.insert_image', { ...target, revision: edit.revision, url: 'https://127.0.0.1/map.png' }), /not a public one/u);
      assert.deepEqual(editor(doc.id), beforeImage);

      const beforeFormat = editor(doc.id);
      edit = await invoke('doc.format', { ...target, revision: edit.revision, section: 1, bold: true });
      assert.match(editor(doc.id).content.html, /<strong>Courier the green proof\.<\/strong>/u);
      assert.match(editor(doc.id).content.html, /<p>Keep the red proof\.<\/p>/u);
      edit = await invoke('doc.undo', { ...target, revision: edit.revision });
      assert.deepEqual(editor(doc.id).content, beforeFormat.content);
      assert.equal(editor(doc.id).pending, beforeFormat.pending);

      const pending = editor(doc.id);
      assert.ok(pending.pending > 0);
      const beforeExport = sqlite("SELECT count(*) AS n FROM library_items WHERE source='office-export'").n;
      await assert.rejects(invoke('doc.export', { ...target, revision: edit.revision, format: 'pdf' }), /\[DIFM_INPUT\]/u);
      await assert.rejects(invoke('office.export', { id: doc.id, revision: edit.revision, format: 'md' }), /\[DIFM_INPUT\]/u);
      assert.equal(sqlite("SELECT count(*) AS n FROM library_items WHERE source='office-export'").n, beforeExport);
      assert.deepEqual(editor(doc.id), pending);
      const saved = await invoke('doc.save', { ...target, revision: edit.revision });
      const output = await invoke('office.export', { id: doc.id, revision: saved.revision, format: 'md' });
      const exported = refId(output.reference);
      assert.equal(output.page, '#/library/' + exported);
      assert.equal(output.pendingSuggestions, 0);
      assert.equal(libraryRow(exported).name, output.name);
      assert.equal(libraryRow(exported).source, 'office-export');
      const markdown = (await libraryBytes(exported)).toString('utf8');
      assert.match(markdown, /## Dispatch\s+Courier the green proof\.\s+## Archive\s+Keep the red proof\./u);
      assert.match(markdown, /Packing note: use a rigid envelope/u);
      assert.doesNotMatch(markdown, /Mail the green proof|Never mail the backup/u);
      assert.deepEqual(libraryRow(unchosen), intact);
    });
  });

test('Docs replaces literal text in a doc without headings, keeps the near match, and refuses a missing match',
  ['doc.replace_text'], () => fixture.turn(async (turn) => {
    const { get, invoke } = subject(turn);
    const created = await invoke('doc.create', { title: 'Roster proof', markdown: 'kiln-blue shift\n\nkiln-blue supplies\n\nkiln-blues stays' });
    const target = { officeId: created.officeId };
    const { revision } = await get('doc.read', target);
    await assert.rejects(invoke('doc.replace_text', { ...target, revision, find: 'kiln-red ', replace: 'kiln-green ' }), /\[DIFM_INPUT\].*not found/u);
    const edit = await invoke('doc.replace_text', { ...target, revision, find: 'kiln-blue ', replace: 'kiln-green ' });
    const html = editor(created.officeId).content.html;
    assert.match(html, /<p>kiln-green shift<\/p>\s*<p>kiln-green supplies<\/p>\s*<p>kiln-blues stays<\/p>/u);
    assert.ok(edit.revision > revision);
  }));

test('Sheet edits bind the saved revision and undo restores the native grid',
  ['sheet.delete_rows', 'sheet.delete_columns', 'sheet.format', 'sheet.merge_cells', 'sheet.style', 'sheet.set_column_width'],
  () => fixture.turn(async (turn) => {
    const { invoke } = subject(turn);
    const { id } = await invoke('sheet.create', { title: 'Grid edits' });
    const edit = (tool, data) => invoke(tool, { officeId: id, revision: editor(id).revision, ...data });
    await edit('sheet.set_range', { range: 'A1:B2', values: [['Title', null], [4, 5]] });
    const stale = editor(id).revision;
    await edit('sheet.merge_cells', { range: 'A1:B1' });
    await assert.rejects(edit('sheet.format', { revision: stale, range: 'A1', style: { bold: true } }));
    await edit('sheet.style', { range: 'A1', bold: true });
    await edit('sheet.set_column_width', { start: 1, count: 1, pixels: 140 });
    const before = editor(id).content;
    const grid = JSON.parse(before.workbook.grid);
    const tab = grid.sheets[grid.sheetOrder[0]];
    assert.equal(tab.columnData[0].w, 140);
    assert.equal(tab.mergeData.length, 1);
    assert.ok(tab.cellData[0][0].s);
    for (const dimension of ['rows', 'columns']) {
      const pending = edit('sheet.delete_' + dimension, { sheet: 'Sheet1', start: 2, count: 1 });
      await turn.approve(['Delete ' + dimension + '?', 'Grid edits', 'Sheet1', 'If this would move or remove chart data, the edit is refused.']);
      await pending;
      assert.ok(editor(id).content.workbook.worksheets[0].cells.every(({ value }) => value !== 5));
      await edit('sheet.undo', {});
      assert.deepEqual(editor(id).content, before);
    }
  }));

test('Sheet styling, sizing, hiding and tab changes reach the saved workbook',
  ['sheet.format', 'sheet.add_sheet', 'sheet.manage_sheet', 'sheet.delete_sheet', 'sheet.undo'],
  () => fixture.turn(async (turn) => {
    const { invoke } = subject(turn);
    const { inputSchema: writeSchema } = await turn.call('describe_tool', { id: 'sheet.set_range' });
    const matrix = writeSchema.properties.values;
    assert.equal(matrix.maxItems, 500);
    assert.equal(matrix.items.maxItems, 256);
    const [scalar, formula] = matrix.items.items.anyOf;
    assert.equal(scalar.anyOf.find((value) => value.type === 'string').maxLength, 32_767);
    assert.equal(formula.properties.formula.maxLength, 8_192);
    const { inputSchema: formatSchema, description } = await turn.call('describe_tool', { id: 'sheet.format' });
    assert.equal(Object.hasOwn(formatSchema.properties, 'freeze'), true);
    assert.match(description, /freez/iu);
    const { id } = await invoke('sheet.create', { title: 'Layout checks' });
    const edit = (tool, data) => invoke(tool, { officeId: id, revision: editor(id).revision, ...data });
    const grid = () => JSON.parse(editor(id).content.workbook.grid);
    const names = () => editor(id).content.workbook.worksheets.map(({ name }) => name);
    await edit('sheet.set_range', { range: 'A1', values: [['Cost']] });
    await edit('sheet.format', { range: 'A1', rowHeight: 40, style: { color: '#ff0000', background: '#00ff00', underline: true,
      strikethrough: true, fontFamily: 'Georgia', align: 'right', verticalAlign: 'middle', wrap: true } });
    await edit('sheet.format', { range: 'B1:C1', hideColumns: true });
    await edit('sheet.format', { range: 'A3:A4', hideRows: true });
    await edit('sheet.format', { range: 'A1', freeze: { rows: 1, columns: 0 } });
    const revision = editor(id).revision;
    await assert.rejects(edit('sheet.format', { range: 'A1', freeze: { rows: -1, columns: 0 } }));
    assert.equal(editor(id).revision, revision);
    const saved = grid();
    const tab = saved.sheets[saved.sheetOrder[0]];
    assert.deepEqual([tab.freeze.ySplit, tab.freeze.xSplit], [1, 0]);
    const style = saved.styles[tab.cellData[0][0].s];
    assert.deepEqual([style.cl.rgb, style.bg.rgb, style.ul.s, style.st.s, style.ff, style.ht, style.vt, style.tb],
      ['#ff0000', '#00ff00', 1, 1, 'Georgia', 3, 2, 3]);
    assert.deepEqual([tab.rowData[0].h, tab.columnData[1].hd, tab.columnData[2].hd, tab.rowData[2].hd], [40, 1, 1, 1]);

    await edit('sheet.add_sheet', { name: 'Draft' });
    await edit('sheet.manage_sheet', { action: 'rename', sheet: 'Draft', name: 'Archive' });
    await edit('sheet.manage_sheet', { action: 'move', sheet: 'Archive', position: 0 });
    assert.deepEqual(names(), ['Archive', 'Sheet1']);
    const before = editor(id).content;
    const pending = edit('sheet.delete_sheet', { sheet: 'Archive' });
    await turn.approve(['Delete worksheet?', 'Layout checks', 'Archive']);
    await pending;
    assert.deepEqual(names(), ['Sheet1']);
    await edit('sheet.undo', {});
    assert.deepEqual(editor(id).content, before);
  }));

test('Sheets builds a budget, checks formulas, formatting and a chart, then undoes and trashes only the copy',
  ['sheet.create', 'sheet.list', 'sheet.open', 'sheet.read_range', 'sheet.set_range', 'sheet.add_rows', 'sheet.add_sheet',
    'sheet.add_chart', 'sheet.format', 'sheet.recalc', 'sheet.undo', 'sheet.rename', 'sheet.duplicate', 'sheet.trash'],
  () => fixture.turn(async (turn) => {
    const { get, invoke } = subject(turn);
    const book = await invoke('sheet.create', { title: 'Studio budget' });
    const decoy = await invoke('sheet.create', { title: 'Studio budget backup' });
    const target = { officeId: book.id };
    const intact = editor(decoy.id);
    assert.equal(officeRow(book.id).title, 'Studio budget');
    const list = await get('sheet.list', { query: 'Studio budget' });
    assert.deepEqual(new Set(list.map(({ id }) => id)), new Set([book.id, decoy.id]));
    assert.equal(list.find(({ id }) => id === book.id).reference, 'OFFICE:' + book.id);
    const opened = await invoke('sheet.open', target);
    expectRecordHref(fixture, opened.route, '#/office-sheets?id=' + book.id);
    await waitForRecordHref(fixture, '#/office-sheets?id=' + book.id);
    assert.ok(officeRow(book.id).opened > 0);

    const read = (range, sheet = 'Sheet1', officeId = book.id) => get('sheet.read_range', { officeId, sheet, range });
    const blank = await read('A1:B1');
    assert.deepEqual(blank.values, [[null, null]]);
    const patch = (id, input) => invoke(id, { ...target, revision: editor(book.id).revision, ...input });
    await patch('sheet.set_range', { range: 'A1:B2', values: [['Item', 'Cost'], ['Paper', 12]] });
    assert.deepEqual((await read('A1:B2')).values, [['Item', 'Cost'], ['Paper', 12]]);
    await patch('sheet.add_rows', { values: [['Ink', 8], ['Total', { formula: '=SUM(B2:B3)' }]] });
    assert.deepEqual((await read('A2:B4')).values, [['Paper', 12], ['Ink', 8], ['Total', { formula: '=SUM(B2:B3)', value: 20 }]]);
    await patch('sheet.add_sheet', { name: 'Archive' });
    const archive = await read('A1:B1', 'Archive');
    assert.deepEqual(archive.sheets.map(({ name }) => name), ['Sheet1', 'Archive']);
    assert.deepEqual(archive.values, [[null, null]]);
    await patch('sheet.format', { range: 'B2:B4', format: 'currency', currency: 'EUR' });
    const { reference: workbookRef } = await invoke('office.export', {
      id: book.id, revision: editor(book.id).revision, format: 'xlsx',
    });
    // XLSX styles and per-cell style assignments prove the format survived export.
    const zip = unzipSync(await libraryBytes(refId(workbookRef)));
    assert.match(strFromU8(zip['xl/styles.xml']), /numFmt[^>]*€[^>]*#/u);
    const xml = strFromU8(zip['xl/worksheets/sheet1.xml']);
    assert.match(xml, /<c\b[^>]*\br="B2"[^>]*\bs="[1-9]\d*"/u);

    const beforeChart = editor(book.id).content;
    const chart = { sheet: 'Sheet1', range: 'A2:B3', title: 'Materials by cost', style: 'bar' };
    await patch('sheet.add_chart', chart);
    assert.deepEqual(editor(book.id).content.charts, [chart]);
    await patch('sheet.undo', {});
    assert.deepEqual(editor(book.id).content, beforeChart);

    // Model an imported/cached workbook left with a stale formula value before recomputation.
    const stale = editor(book.id).content;
    stale.workbook.worksheets[0].cells.find(({ formula }) => formula === '=SUM(B2:B3)').value = 99;
    sqlite('UPDATE embedded_editors SET content=? WHERE key=(SELECT resource FROM office_items WHERE id=?)',
      [JSON.stringify(stale), book.id], 'run');
    assert.deepEqual((await read('B4')).values, [[{ formula: '=SUM(B2:B3)', value: 99 }]]);
    await patch('sheet.recalc', {});
    assert.deepEqual((await read('B4')).values, [[{ formula: '=SUM(B2:B3)', value: 20 }]]);
    assert.deepEqual((await read('A1:B1', 'Archive')).values, [[null, null]]);

    const renamed = await invoke('sheet.rename', { ...target, revision: book.revision, title: 'Studio budget approved' });
    assert.equal(officeRow(book.id).title, 'Studio budget approved');
    const copy = await invoke('sheet.duplicate', { ...target, revision: renamed.revision });
    assert.notEqual(copy.id, book.id);
    assert.equal(officeRow(copy.id).title, 'Studio budget approved (copy)');
    assert.deepEqual((await read('A2:B4', 'Sheet1', copy.id)).values, (await read('A2:B4')).values);
    const trashing = invoke('sheet.trash', { officeId: copy.id, revision: copy.revision, trashed: true });
    await turn.approve(['Move spreadsheet to Trash?', 'Studio budget approved (copy)']);
    await trashing;
    assert.deepEqual((await get('sheet.list', { trash: true, query: 'Studio budget' })).map(({ id }) => id), [copy.id]);
    assert.equal(officeRow(book.id).trashed, 0);
    assert.equal(officeRow(decoy.id).title, 'Studio budget backup');
    assert.deepEqual(editor(decoy.id), intact);
  }));

test('Library Sheets inspects and queries the chosen CSV, saves the result, and edits only a fresh copy',
  ['sheet.inspect', 'sheet.query', 'sheet.saveResult', 'sheet.setRange'],
  async () => {
    const contents = 'Region,Units\nWest,2\nEast,5\nWest,3\n';
    const source = await drop('Regional stock.csv', 'text/csv', contents);
    const decoy = await drop('Regional stock backup.csv', 'text/csv', 'Region,Units\nWest,999\n');
    const intact = libraryRow(decoy);
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      const target = { reference: reference(source) };
      const analysis = await get('sheet.inspect', target);
      assert.equal(analysis.rowCount, 3);
      assert.deepEqual(analysis.columns.map(({ name, type }) => [name, type]), [['Region', 'VARCHAR'], ['Units', 'DOUBLE']]);
      assert.deepEqual(analysis.sample, [['West', 2], ['East', 5], ['West', 3]]);
      const sql = 'SELECT Region, CAST(SUM(Units) AS INTEGER) AS Total FROM sheet GROUP BY Region ORDER BY Region';
      const query = await get('sheet.query', { ...target, sql });
      assert.deepEqual(query.columns, ['Region', 'Total']);
      assert.deepEqual(query.rows, [['East', 5], ['West', 5]]);
      assert.equal(query.truncated, false);
      const saved = await invoke('sheet.saveResult', { ...target, sql, name: 'Regional totals' });
      assert.equal(saved.rowCount, 2);
      assert.equal(libraryRow(refId(saved.reference)).name, 'Regional totals.csv');
      assert.equal((await libraryBytes(refId(saved.reference))).toString('utf8').trim().replaceAll('\r', ''), 'Region,Total\nEast,5\nWest,5');

      const changed = await invoke('sheet.setRange', {
        id: source, edits: [{ sheet: analysis.sheet, row: 1, column: 1, value: 6 }],
      });
      assert.notEqual(changed.id, source);
      assert.equal(libraryRow(changed.id).source, 'sheet-copy');
      assert.equal((await libraryBytes(changed.id)).toString('utf8').trim().replaceAll('\r', ''), 'Region,Units\nWest,6\nEast,5\nWest,3');
      assert.equal((await libraryBytes(source)).toString('utf8'), contents);
      assert.deepEqual(libraryRow(decoy), intact);
    });
  });

async function samplePdf(title, pages, fieldValue) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([612, 792]);
    for (const [text, x, y] of lines) page.drawText(text, { x, y, size: 22, font });
  }
  if (fieldValue !== undefined) {
    const field = doc.getForm().createTextField('Recipient');
    field.setText(fieldValue);
    field.addToPage(doc.getPage(0), { x: 175, y: 600, width: 220, height: 35, font });
  }
  return doc.save();
}

function pdfResult(result) {
  assert.equal(result.kind, 'ok', JSON.stringify(result));
  return result.value;
}

test('PDFs resolves a shared Library reference, opens its viewer, searches the selected page, and renames only that PDF',
  ['pdf.import', 'pdf.list', 'pdf.open', 'pdf.find_text', 'pdf.set_view', 'pdf.view_state', 'pdf.rename'],
  async () => {
    const source = await drop('Ring fitting.pdf', 'application/pdf', await samplePdf('Ring fitting', [
      [['Checklist cover', 64, 690], ['Ring fitting draft', 64, 645]],
      [['Ring fitting appointment', 64, 690]],
    ]));
    const decoy = await drop('Ring fitting backup.pdf', 'application/pdf',
      await samplePdf('Ring fitting backup', [[['Ring fitting backup', 64, 690]]]), false);
    const intact = libraryRow(decoy);
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      const target = { id: source };
      const n = sqlite("SELECT count(*) AS n FROM library_items WHERE mime='application/pdf'").n;
      const result = await invoke('pdf.import', { reference: reference(source) });
      assert.equal(result.imported.id, source);
      assert.equal(result.imported.name, 'Ring fitting.pdf');
      assert.equal(result.imported.pages, 2);
      assert.equal(sqlite("SELECT count(*) AS n FROM library_items WHERE mime='application/pdf'").n, n);
      const listed = await get('pdf.list', { query: 'ring fitting' });
      assert.deepEqual(listed.map(({ id, pages }) => [id, pages]), [[source, 2]]);
      assert.deepEqual(listed[0].signing, { fields: 0, pending: 0 });
      await assert.rejects(invoke('pdf.open', { id: decoy }), /\[DIFM_INPUT\]/u);
      const opened = await invoke('pdf.open', target);
      assert.equal(opened.opened.id, source);
      await waitForRecordHref(fixture, '#/pdfs/' + source);

      const found = await get('pdf.find_text', { ...target, query: 'ring FITTING', pages: [2], includeLines: false });
      assert.deepEqual(found.map(({ page, text, source }) => [page, text, source]), [[2, 'Ring fitting appointment', 'text']]);
      const [{ bounds }] = found;
      assert.ok(bounds.x > 0 && bounds.x < 0.2 && bounds.width > 0.2 && bounds.width < 0.8);
      assert.ok(bounds.y > 0 && bounds.y < 0.3 && bounds.height > 0);

      const initial = await get('pdf.view_state', target);
      assert.deepEqual([initial.page, initial.zoom, initial.findOpen], [1, 100, false]);
      await invoke('pdf.set_view', { ...target, page: 2, zoom: 150, findOpen: true });
      const view = await get('pdf.view_state', target);
      assert.deepEqual([view.page, view.zoom, view.findOpen], [2, 150, true]);

      await invoke('pdf.rename', { ...target, name: 'Ring fitting signed review' });
      const renamed = await get('pdf.list', { query: 'signed review' });
      assert.deepEqual(renamed.map(({ id, name }) => [id, name]), [[source, 'Ring fitting signed review.pdf']]);
      assert.equal(libraryRow(source).name, 'Ring fitting signed review.pdf');
      assert.deepEqual(libraryRow(decoy), intact);
    });
    const toolbar = fixture.page.getByRole('toolbar', { name: 'PDF viewer tools' });
    await toolbar.getByText('2 / 2', { exact: true }).waitFor();
    await toolbar.getByText('150%', { exact: true }).waitFor();
  });

test('PDFs inspects a form, fills a draft, and merges and splits the exact source pages in order',
  ['pdf.inspect', 'pdf.extract', 'pdf.fill', 'pdf.merge', 'pdf.split'],
  async () => {
    const source = await drop('Dispatch request.pdf', 'application/pdf', await samplePdf('Dispatch request', [
      [['DISPATCH COVER', 64, 700]],
      [['PACKING INSTRUCTIONS', 64, 700]],
    ], 'Unassigned'));
    const appendix = await drop('Dispatch appendix.pdf', 'application/pdf',
      await samplePdf('Dispatch appendix', [[['APPENDIX DELIVERY WINDOW', 64, 700]]]));
    const decoy = await drop('Dispatch request backup.pdf', 'application/pdf',
      await samplePdf('Backup request', [[['BACKUP ONLY', 64, 700]]], 'Backup recipient'));
    const original = libraryRow(source);
    const intact = libraryRow(decoy);
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      const extract = async (fileId, pages) => pdfResult(await get('pdf.extract', { fileId, ...(pages && { pages }) })).pages;
      const info = pdfResult(await get('pdf.inspect', { fileId: source }));
      assert.equal(info.pageCount, 2);
      assert.equal(info.metadata.title, 'Dispatch request');
      assert.equal(info.hasTextLayer, true);
      assert.deepEqual(info.fields.map(({ name, type, value }) => [name, type, value]), [['Recipient', 'text', 'Unassigned']]);
      assert.deepEqual(await extract(source, [2]), [{ page: 2, text: 'PACKING INSTRUCTIONS' }]);

      const filled = pdfResult(await invoke('pdf.fill', { fileId: source, values: { Recipient: 'Fixture Recipient' } })).drafts;
      assert.equal(filled.length, 1);
      const [draft] = filled;
      assert.notEqual(draft.id, source);
      assert.equal(libraryRow(draft.id).source, 'pdf-draft');
      assert.equal(libraryRow(draft.id).name, 'Dispatch request-filled.pdf');
      const filledDoc = await PDFDocument.load(await libraryBytes(draft.id));
      assert.equal(filledDoc.getForm().getTextField('Recipient').getText(), 'Fixture Recipient');

      const { drafts: [merged] } = pdfResult(await invoke('pdf.merge', { fileIds: [appendix, draft.id] }));
      assert.equal(libraryRow(merged.id).source, 'pdf-draft');
      assert.equal((await PDFDocument.load(await libraryBytes(merged.id))).getPageCount(), 3);
      assert.deepEqual((await extract(merged.id)).map(({ text }) => text.replace(/\s+/gu, ' ')),
        ['APPENDIX DELIVERY WINDOW', 'DISPATCH COVER Fixture Recipient', 'PACKING INSTRUCTIONS']);
      const { drafts } = pdfResult(await invoke('pdf.split', { fileId: merged.id, ranges: [{ start: 2, end: 3 }, { start: 1, end: 1 }] }));
      assert.deepEqual(drafts.map(({ name }) => name), ['Merged PDFs-pages-2-3.pdf', 'Merged PDFs-pages-1-1.pdf']);
      assert.deepEqual((await extract(drafts[0].id)).map(({ page, text }) => [page, text.replace(/\s+/gu, ' ')]),
        [[1, 'DISPATCH COVER Fixture Recipient'], [2, 'PACKING INSTRUCTIONS']]);
      assert.deepEqual(await extract(drafts[1].id), [{ page: 1, text: 'APPENDIX DELIVERY WINDOW' }]);
      assert.deepEqual(libraryRow(source), original);
      assert.equal((await PDFDocument.load(await libraryBytes(source))).getForm().getTextField('Recipient').getText(), 'Unassigned');
      assert.deepEqual(libraryRow(decoy), intact);
    });
  });

test('Signing detects a candidate, edits exact fields, and refuses to sign or finalize without the signer',
  ['pdf.detect_sign_fields', 'pdf.add_fields', 'pdf.set_signer', 'pdf.update_field', 'pdf.remove_field',
    'pdf.undo_remove_field', 'pdf.apply_saved_signature', 'pdf.finish_signing'],
  async () => {
    const id = await drop('Fixture release.pdf', 'application/pdf', await samplePdf('Fixture release', [
      [['Fixture release', 64, 700]],
      [['Signature: _____________________', 64, 650]],
    ]));
    const backup = await drop('Fixture release backup.pdf', 'application/pdf',
      await samplePdf('Fixture release backup', [[['BACKUP ONLY', 64, 700]]]));
    const source = libraryRow(id);
    const backupRow = libraryRow(backup);
    const persisted = () => JSON.parse(sqlite('SELECT data FROM pdf_signing_drafts WHERE source_id=?', [id]).data);
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      const detected = await get('pdf.detect_sign_fields', { id });
      assert.equal(detected.documentName, 'Fixture release.pdf');
      assert.deepEqual(detected.fields, []);
      const candidate = detected.suggestions.find(({ page, label }) => page === 2 && /signature/iu.test(label));
      assert.ok(candidate, JSON.stringify(detected.suggestions));
      assert.equal(candidate.source, 'text');
      assert.ok(candidate.width > 0 && candidate.y > 0 && candidate.y < 1);

      const signature = { kind: 'signature', page: 2, signer: '', required: true, x: 0.2, y: 0.3, width: 0.3, height: 0.06 };
      const initials = { ...signature, kind: 'initials', page: 1, x: 0.1 };
      const added = await invoke('pdf.add_fields', { id, revision: detected.revision, fields: [signature, initials] });
      const [sign, initial] = added.fields;
      assert.deepEqual(persisted().fields, [{ ...signature, id: sign.id }, { ...initials, id: initial.id }]);
      const named = await invoke('pdf.set_signer', { id, revision: added.revision, signer: 'Fixture Signer' });
      assert.equal(persisted().signer, 'Fixture Signer');
      assert.deepEqual(persisted().fields.map(({ signer }) => signer), ['', '']);
      const changes = { signer: 'Fixture Signer', x: 0.25 };
      const updated = await invoke('pdf.update_field', { id, revision: named.revision, fieldId: sign.id, changes });
      const expected = { ...signature, ...changes, id: sign.id };
      assert.deepEqual(persisted().fields, [expected, { ...initials, id: initial.id }]);
      const removed = await invoke('pdf.remove_field', { id, revision: updated.revision, fieldId: initial.id });
      assert.deepEqual(persisted().fields, [expected]);
      // Undo brings back exactly the removed field; the other field is untouched.
      const restored = await invoke('pdf.undo_remove_field', { id, fieldId: initial.id });
      assert.ok(restored.revision > removed.revision);
      const byId = (fields) => [...fields].sort((a, b) => a.id.localeCompare(b.id));
      assert.deepEqual(byId(persisted().fields), byId([expected, { ...initials, id: initial.id }]));
      const trimmed = await invoke('pdf.remove_field', { id, revision: restored.revision, fieldId: initial.id });
      assert.deepEqual(persisted().fields, [expected]);
      const signing = await get('pdf.signing_state', { id });
      assert.equal(signing.fields[0].canApplySavedSignature, false);
      assert.equal(signing.fields[0].completed, false);

      const beforeRefusal = persisted();
      const applyRefusal = await invoke('pdf.apply_saved_signature', { id, revision: trimmed.revision, fieldId: sign.id })
        .then(() => null, (error) => error.message);
      assert.deepEqual(persisted(), beforeRefusal);
      const finishRefusal = await invoke('pdf.finish_signing', { id, revision: trimmed.revision })
        .then(() => null, (error) => error.message);
      assert.deepEqual(persisted(), beforeRefusal);
      assert.deepEqual(libraryRow(id), source);
      assert.equal(sqlite("SELECT count(*) AS n FROM library_items WHERE source='pdf-signed'").n, 0);
      assert.equal(sqlite('SELECT count(*) AS n FROM pdf_signing_audit WHERE source_id=?', [id]).n, 0);
      assert.equal(sqlite('SELECT revision FROM pdf_signing_drafts WHERE source_id=?', [backup]), undefined);
      assert.deepEqual(libraryRow(backup), backupRow);
      for (const refusal of [applyRefusal, finishRefusal]) {
        assert.match(refusal ?? '', /\[DIFM_HUMAN_REQUIRED\].*This action needs the workspace operator\./u);
      }
      const handoff = await invoke('pdf.start_signing', { id });
      assert.equal(handoff.guided, true);
      assert.equal(handoff.panel, 'sign');
      await waitForRecordHref(fixture, '#/pdfs/' + id + '/sign');
      assert.deepEqual(persisted(), beforeRefusal);
    });
  });

test('OCR scans one selected PDF page, then prepares exact labeled and tabular review values',
  ['file.ocr', 'file.ocrState', 'file.extract_fields', 'file.extract_table'],
  async () => {
    const id = await drop('Packing receipt.pdf', 'application/pdf', await samplePdf('Packing receipt', [
      [['WRONG PAGE', 64, 690], ['Order: 9999', 64, 640]],
      [['Order: 4827', 64, 690],
        ['ITEM', 64, 610], ['QTY', 330, 610],
        ['PAPER', 64, 560], ['12', 330, 560],
        ['INK', 64, 510], ['8', 330, 510],
        ['TOTAL', 64, 460], ['20', 330, 460]],
    ]));
    const decoy = await drop('Packing receipt backup.pdf', 'application/pdf',
      await samplePdf('Packing receipt backup', [[['Order: 7777', 64, 690]]]));
    const intact = libraryRow(decoy);
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      const target = { reference: reference(id) };
      const range = { first: 2, last: 2 };
      const empty = await get('file.ocrState', target);
      assert.equal(empty.pageCount, null);
      assert.deepEqual(empty.pages, []);

      const scan = await invoke('file.ocr', { ...target, range });
      assert.equal(scan.pageCount, 2);
      assert.deepEqual(scan.pages, [{ page: 2, hasText: true }]);
      assert.match(scan.text, /Order:\s*4827/iu);
      assert.doesNotMatch(scan.text, /9999|7777/u);
      const state = await get('file.ocrState', target);
      assert.equal(state.pageCount, 2);
      assert.deepEqual(state.pages, [{ page: 2, engine: 'local' }]);
      const readReview = () => JSON.parse(sqlite('SELECT content FROM library_extract_reviews WHERE item_id=?', [id]).content);
      const fields = await invoke('file.extract_fields', { ...target, range, schema: {
        fields: [{ name: 'Order number', type: 'number', labels: ['Order'] }],
      } });
      assert.deepEqual({ pages: fields.pages, columns: fields.columns, rowCount: fields.rowCount, libraryPath: fields.libraryPath },
        { pages: [2], columns: ['Order number'], rowCount: 1, libraryPath: '#/library/' + id });
      const fieldReview = readReview();
      assert.equal(fieldReview.id, fields.reviewId);
      assert.equal(fieldReview.rows[0][0].raw, '4827');
      assert.equal(fieldReview.rows[0][0].source.page, 2);

      const table = await invoke('file.extract_table', { ...target, range, schema: {
        columns: [{ name: 'Item', type: 'text' }, { name: 'Qty', type: 'number' }], stopLabels: ['Total'],
      } });
      const tableReview = readReview();
      assert.notEqual(table.reviewId, fields.reviewId);
      assert.equal(tableReview.id, table.reviewId);
      assert.equal(table.rowCount, 2);
      assert.deepEqual(table.columns, ['Item', 'Qty']);
      assert.deepEqual(tableReview.rows.map((row) => row.map(({ raw }) => raw)), [['PAPER', '12'], ['INK', '8']]);
      assert.ok(tableReview.rows.flat().every(({ source }) => source.page === 2 && source.right > source.left));
      const backupState = await get('file.ocrState', { reference: reference(decoy) });
      assert.deepEqual([backupState.pageCount, backupState.pages], [null, []]);
      assert.equal(sqlite('SELECT content FROM library_extract_reviews WHERE item_id=?', [decoy]), undefined);
      assert.deepEqual(libraryRow(decoy), intact);
    });
  });
