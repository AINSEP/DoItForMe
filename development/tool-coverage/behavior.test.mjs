import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { createFixture, expectRecordHref, waitForRecordHref } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const directory = process.env.DIFM_COVERAGE_EVIDENCE;
let fixture;
const test = coverageTests(directory, () => fixture?.page);
before(async () => { fixture = await createFixture(directory, 'behavior'); });
after(async () => { await fixture?.close(); });

function sqlite(sql, params = [], readOnly = true, mode = 'get') {
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { readOnly, timeout: 5000 });
  try { return db.prepare(sql)[mode](...params); }
  finally { db.close(); }
}

const subject = ({ call }) => ({
  invoke: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
  get: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
});

test('Calendar saves, moves and trashes the exact local event; agenda reads observe the changes',
  ['execute_delegated_tool', 'calendar.create', 'calendar.update', 'calendar.delete', 'calendar.read', 'calendar.today', 'dashboard.get'],
  () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const day = new Date().toISOString().slice(0, 10);
    const dateAfter = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
    const bounds = { start: day + 'T00:00:00Z', end: dateAfter + 'T00:00:00Z', timeZone: 'UTC' };
    const time = (hour) => day + 'T' + hour + ':00:00Z';
    const original = await invoke('calendar.create', { title: 'Coverage fitting', start: time('10'), end: time('11'), timeZone: 'UTC', location: 'Studio' });
    const decoy = await invoke('calendar.create', { title: 'Coverage fitting backup', start: time('09'), end: time('10'), timeZone: 'UTC' });
    const find = async (id) => (await get('calendar.read', bounds)).entries.find(({ eventId }) => eventId === id);
    const saved = await find(original.eventId);
    assert.equal(saved.title, 'Coverage fitting');
    assert.equal(Date.parse(saved.start), Date.parse(time('10')));
    assert.equal(Date.parse(saved.end), Date.parse(time('11')));
    assert.equal(saved.etag, original.etag);
    const moved = await invoke('calendar.update', { eventId: saved.eventId, etag: saved.etag, start: time('14'), end: time('15') });
    assert.equal(moved.eventId, original.eventId);
    assert.notEqual(moved.etag, original.etag);
    const readback = await find(original.eventId);
    assert.equal(Date.parse(readback.start), Date.parse(time('14')));
    assert.equal(Date.parse(readback.end), Date.parse(time('15')));
    assert.equal((await find(decoy.eventId)).etag, decoy.etag);
    const agenda = await get('calendar.today');
    assert.equal(agenda.date, day);
    const hour = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
    assert.deepEqual(agenda.rows.filter(([title]) => title === 'Coverage fitting'),
      [['Coverage fitting', hour(time('14')), hour(time('15')), 'Studio']]);
    const dashboard = await get('dashboard.get');
    const agendaItem = dashboard.calendar.items.find(({ eventId }) => eventId === original.eventId);
    assert.equal(agendaItem.title, 'Coverage fitting');
    assert.equal(agendaItem.at, Date.parse(time('14')));
    assert.match(agendaItem.href, new RegExp(original.eventId));
    const removal = invoke('calendar.delete', { eventId: moved.eventId, etag: moved.etag });
    await turn.approve(['Move event to Trash?', 'Coverage fitting']);
    const { trashId } = await removal;
    assert.equal(sqlite('SELECT record_id FROM trash_items WHERE id=?', [trashId]).record_id, original.eventId);
    assert.equal(await find(original.eventId), undefined);
    assert.equal((await find(decoy.eventId)).etag, decoy.etag);
  }, { workspace: { page: 'calendar', timeZone: 'UTC' } }));

test('Office edits the selected document and exports the accepted revision to actual Word bytes',
  ['doc.create', 'doc.read', 'doc.insert', 'doc.save', 'doc.export'],
  () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const title = 'Coverage handoff';
    const doc = await invoke('doc.create', { title, markdown: 'Original sample paragraph.' });
    const target = { officeId: doc.officeId };
    const before = await get('doc.read', target);
    assert.match(JSON.stringify(before), /Original sample paragraph/u);
    const edit = await invoke('doc.insert', { ...target, revision: before.revision, markdown: 'Added coverage milestone.' });
    assert.notEqual(edit.revision, before.revision);
    const saved = await invoke('doc.save', { ...target, revision: edit.revision });
    assert.equal(saved.saved, true);
    assert.equal(saved.pending, 0);
    const readback = await get('doc.read', target);
    assert.equal(readback.savedRevision, saved.revision);
    assert.match(JSON.stringify(readback), /Original sample paragraph[\s\S]*Added coverage milestone/u);
    const result = await invoke('doc.export', { ...target, revision: saved.revision, format: 'docx' });
    assert.equal(result.revision, saved.revision);
    assert.equal(result.files.length, 1);
    const [file] = result.files;
    assert.equal(file.name, title + '.docx');
    assert.equal(file.path, '#/library/' + file.libraryId);
    const blob = sqlite('SELECT name, sha256, mime FROM library_items WHERE id=?', [file.libraryId]);
    assert.equal(blob.name, file.name);
    assert.equal(blob.mime, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    assert.match(blob.sha256, /^[a-f0-9]{64}$/u);
    const resultBytes = await readFile(join(fixture.host.profile, 'library', blob.sha256));
    assert.equal(createHash('sha256').update(resultBytes).digest('hex'), blob.sha256);
    const xml = strFromU8(unzipSync(resultBytes)['word/document.xml']);
    assert.match(xml, /Original sample paragraph[\s\S]*Added coverage milestone/u);
  }));

test('A blank document accepts an explicitly empty Markdown body', ['doc.create'], () => fixture.turn(async (turn) => {
  const { invoke, get } = subject(turn);
  const title = 'Coverage blank handoff';
  const doc = await invoke('doc.create', { title, markdown: '' });
  assert.equal(doc.title, title);
  const result = await get('doc.read', { officeId: doc.officeId });
  assert.equal(result.text.trim(), '');
}));

test('Signing persists one empty field and hands that exact synthetic PDF to the human',
  ['pdf.signing_state', 'pdf.add_field', 'pdf.start_signing'], async () => {
    const pdf = await PDFDocument.create();
    for (let n = 0; n < 3; n++) pdf.addPage();
    const id = await fixture.page.evaluate(async (bytes) => {
      const name = 'Coverage sample.pdf';
      const file = new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });
      const drop = await window.difm.library.drop({ files: [file] });
      if (drop.imported !== 1) throw new Error('Could not import synthetic PDF');
      const found = await window.difm.library.request({ type: 'list', filter: { query: name } });
      return found.items.find((row) => row.name === name).id;
    }, [...await pdf.save()]);
    await fixture.turn(async (turn) => {
      const { invoke, get } = subject(turn);
      const initial = await get('pdf.signing_state', { id });
      assert.deepEqual(initial.fields, []);
      const field = { kind: 'signature', page: 3, signer: '', required: true, x: 0.2, y: 0.25, width: 0.3, height: 0.08 };
      const after = await invoke('pdf.add_field', { id, revision: initial.revision, field });
      assert.equal(after.fields.length, 1);
      const draft = await get('pdf.signing_state', { id });
      assert.equal(draft.fields.length, 1);
      assert.equal(draft.fields[0].id, after.fields[0].id);
      assert.equal(draft.fields[0].page, 3);
      assert.equal(draft.fields[0].kind, 'signature');
      assert.equal(draft.fields[0].completed, false);
      assert.equal(draft.fields[0].canApplySavedSignature, false);
      for (const [key, value] of Object.entries(field)) assert.equal(draft.fields[0][key], value);
      const stored = JSON.parse(sqlite('SELECT data FROM pdf_signing_drafts WHERE source_id=?', [id]).data);
      assert.deepEqual(stored.fields, [{ ...field, id: after.fields[0].id }]);
      const opened = await invoke('pdf.start_signing', { id });
      assert.equal(opened.panel, 'sign');
      assert.equal(opened.guided, true);
      await waitForRecordHref(fixture, '#/pdfs/' + id + '/sign');
      assert.equal(sqlite('SELECT count(*) AS n FROM pdf_signing_audit WHERE source_id=?', [id]).n, 0);
    }, { workspace: { page: 'pdfs', recordId: id } });
  });

test('Inbox reads the exact saved proposal and returns a review link without deciding',
  ['actionItems.pending'], async () => {
    const seed = (title) => {
      const id = randomUUID();
      sqlite(`INSERT INTO action_items(id,fingerprint,source_kind,source_id,source_title,title,quote,location)
        VALUES (?, ?, 'doc', ?, 'Fixture notes', ?, 'Call the venue', 'Section 2')`, [id, id, randomUUID(), title], false, 'run');
      return id;
    };
    const chosen = seed('Book the venue');
    seed('Book the venue backup');
    await fixture.turn(async (turn) => {
      const result = await subject(turn).get('actionItems.pending', { id: chosen });
      assert.equal(result.items.length, 1);
      assert.equal(result.items[0].id, chosen);
      assert.equal(result.items[0].title, 'Book the venue');
      assert.equal(result.items[0].quote, 'Call the venue');
      expectRecordHref(fixture, result.items[0].href, '#/action-items?item=' + chosen);
      assert.deepEqual({ ...sqlite('SELECT state, task_id FROM action_items WHERE id=?', [chosen]) }, { state: 'pending', task_id: null });
    });
  });

test('Navigation opens the requested workspace route and confirms it against the renderer',
  ['navigation.open'], () => fixture.turn(async (turn) => {
    const result = await subject(turn).invoke('navigation.open', { page: 'calendar' });
    assert.equal(result.ok, true);
    assert.equal(result.href, '#/calendar');
    assert.equal(result.selection, 'confirmed');
    await fixture.page.waitForURL('**/#/calendar');
  }));

test('Browser status selects connected AINSEP and does not confuse an absent companion with a live connection',
  ['browser.control_status', 'mcp__ainsep-browser__list_connected_browsers'], async () => {
    await fixture.turn(async (turn) => {
      assert.deepEqual(await subject(turn).get('browser.control_status'),
        { provider: 'ainsep', status: 'selected', reason: 'AINSEP is connected to Chrome and has first priority.' });
      const result = await turn.call('execute_readonly_delegated_tool',
        { toolId: 'mcp__ainsep-browser__list_connected_browsers', input: {} });
      assert.deepEqual(result.federated,
        { connectionId: 'ainsep-browser', tool: 'list_connected_browsers', remoteReportedError: false });
      assert.match(result.untrusted, /"structuredContent":\{"browsers":\[\{"browser":"chrome"\}\]\}/u);
      const rows = await turn.catalog();
      // Owner rule (12-20): tools are never hidden by caller or by another browser being selected.
      assert.equal(rows.find(({ name }) => name === 'tab.navigate')?.available, true);
    });
    const decoy = await createFixture(directory, 'browser-without-companion', { withCompanion: false });
    try {
      await decoy.turn(async (turn) => {
        assert.deepEqual(await subject(turn).get('browser.control_status'), { provider: 'none', status: 'unavailable',
          reason: 'No browser could be used in this turn.' });
        assert(!(await turn.catalog()).some(({ name, available }) => available && name.startsWith('mcp__ainsep-browser__')));
      });
    } finally { await decoy.close(); }
  });
