import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createFixture, waitForRecordHref, expectRecordHref } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;
before(async () => { fixture = await createFixture(); await watchApprovals(); });
after(async () => { await fixture?.close(); });

function sql(query, params = [], mode = 'get') {
  // A fixture seed can coincide with a brief write from the live host.
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { readOnly: mode !== 'run', timeout: 5000 });
  try { return db.prepare(query)[mode](...params); }
  finally { db.close(); }
}

// The page saves an opened file's tab after the address changes.
async function waitForSavedFileTab(key) {
  const deadline = Date.now() + 10_000;
  const saved = () => JSON.parse(sql('SELECT state FROM file_view_preferences WHERE id=1')?.state ?? '{}').openFiles ?? [];
  while (!saved().includes(key)) {
    assert.ok(Date.now() < deadline, 'The opened file never got a saved tab');
    await delay(50);
  }
}

const subject = ({ call }) => ({
  invoke: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
  get: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
});

function libraryRow(id) {
  const row = sql('SELECT name, mime, sha256, size, tags, shared FROM library_items WHERE id=?', [id]);
  return row && { ...row, tags: JSON.parse(row.tags) };
}

function placements(key) {
  return sql('SELECT folder_id FROM file_placements WHERE item_key=? ORDER BY folder_id', [key], 'all').map(({ folder_id }) => folder_id);
}

async function artifact(invoke, name, content, options = {}) {
  const result = await invoke('library.import', { name, content, ...options });
  assert.match(result.reference, /^LIB:[a-f0-9-]{36}$/u);
  const id = result.reference.slice(4);
  return { ...result, id, key: 'library:' + id };
}

test('Collections expose typed schemas and preserve a decoy through create, update, trash and undo',
  ['collection.list', 'collection.query', 'collection.write'], async () => {
    const collection = randomUUID();
    const other = randomUUID();
    const schema = { id: 'coverage-requests', title: 'Coverage requests', fields: [
      { id: 'subject', title: 'Subject', type: 'text', required: true },
      { id: 'priority', title: 'Priority', type: 'number' },
    ] };
    const otherSchema = { ...schema, id: 'coverage-archive', title: 'Coverage archive' };
    // Collections are created by page/template setup. Seed only the two empty schemas.
    for (const [id, value] of [[collection, schema], [other, otherSchema]]) {
      sql('INSERT INTO record_collections (id, schema) VALUES (?, ?)', [id, JSON.stringify(value)], 'run');
    }
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      const listed = await get('collection.list');
      assert.deepEqual(listed.find(({ id }) => id === collection), { id: collection, schema });
      assert.deepEqual(listed.find(({ id }) => id === other), { id: other, schema: otherSchema });

      const write = (mutation) => invoke('collection.write', { collection, mutation });
      const query = (input = {}) => get('collection.query', { collection, ...input });
      const chosen = { subject: 'Courier request', priority: 2 };
      const standby = { subject: 'Courier backup', priority: 5 };
      await write({ operation: 'create', values: chosen });
      await write({ operation: 'create', values: standby });
      const initial = await query({ filter: chosen });
      assert.deepEqual(initial.schema, schema);
      assert.equal(initial.rows.length, 1);
      const [row] = initial.rows;
      assert.deepEqual(row.values, chosen);
      assert.equal(row.revision, 1);
      const [decoy] = (await query({ filter: standby })).rows;
      assert.deepEqual(decoy.values, standby);

      await write({ operation: 'patch', row: row.id, rowRevision: row.revision, values: { priority: 8 } });
      const sorted = await query({ format: 'table', fields: ['subject', 'priority'], sort: { field: 'priority', direction: 'desc' } });
      assert.deepEqual(sorted, [[chosen.subject, 8], [standby.subject, 5]]);
      const patched = (await query()).rows.find(({ id }) => id === row.id);
      assert.equal(patched.revision, row.revision + 1);
      await reviewed(invoke, { command: 'collection.write', input: { collection, mutation: { operation: 'delete', row: row.id, rowRevision: patched.revision } },
        title: 'Delete row?', target: chosen.subject, decoy: standby.subject });
      const deleted = await query();
      assert.deepEqual(deleted.rows, [decoy]);
      assert.deepEqual(deleted.deleted, [{ id: row.id, revision: patched.revision + 1, values: null, canUndo: true }]);
      await write({ operation: 'undo', row: row.id, rowRevision: deleted.deleted[0].revision });
      const restored = await query();
      assert.deepEqual(restored.deleted, []);
      assert.deepEqual(restored.rows.find(({ id }) => id === row.id)?.values, { ...chosen, priority: 8 });
      assert.deepEqual(restored.rows.find(({ id }) => id === decoy.id), decoy);
      assert.deepEqual((await get('collection.query', { collection: other })).rows, []);
    });
  });

test('Folder paths, labels and placements follow the chosen file, including the viewer round trip',
  ['files.folder.create', 'files.folder.rename', 'files.folder.color', 'files.folder.move', 'files.list', 'files.get',
    'files.move', 'files.item.add', 'files.item.remove', 'files.label.add', 'files.label.remove', 'files.tags', 'files.search',
    'files.locate', 'files.open', 'files.read', 'files.back', 'files.view', 'files.rename', 'files.duplicate'],
  () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const content = 'Coverage shipping notes contain zircon convoy 359.';
    const item = await artifact(invoke, 'Coverage shipping.txt', content, { tags: ['old'] });
    const decoy = await artifact(invoke, 'Coverage shipping backup.txt', 'Backup route only.', { tags: ['backup'] });
    const decoyBefore = libraryRow(decoy.id);
    const folder = await invoke('files.folder.create', { path: 'Coverage dispatch/Incoming', color: 'blue' });
    const parent = await invoke('files.folder.create', { name: 'Coverage cabinets' });
    const standby = await invoke('files.folder.create', { name: 'Coverage standby' });
    const folderRow = (id) => ({ ...sql('SELECT name, parent_id, color FROM file_folders WHERE id=?', [id]) });
    assert.deepEqual(folderRow(folder.id), { name: 'Incoming', parent_id: folder.parentId, color: 'blue' });
    assert.notEqual(folder.parentId, parent.id);
    assert.equal((await invoke('files.folder.create', { path: 'Coverage dispatch/Incoming' })).id, folder.id);
    await invoke('files.folder.rename', { id: folder.id, name: 'Outgoing' });
    await invoke('files.folder.color', { id: folder.id, color: 'orange' });
    await invoke('files.folder.move', { id: folder.id, parentId: parent.id });
    assert.deepEqual(folderRow(folder.id), { name: 'Outgoing', parent_id: parent.id, color: 'orange' });
    assert.deepEqual(folderRow(standby.id), { name: 'Coverage standby', parent_id: null, color: null });

    await invoke('files.move', { keys: [item.key], folderId: folder.id, fromFolderId: null });
    await invoke('files.move', { keys: [decoy.key], folderId: standby.id, fromFolderId: null });
    assert.deepEqual(placements(item.key), [folder.id]);
    await invoke('files.item.add', { keys: [item.key], folderId: standby.id });
    assert.deepEqual(placements(item.key), [folder.id, standby.id].sort());
    await invoke('files.item.remove', { keys: [item.key], folderId: standby.id });
    assert.deepEqual(placements(item.key), [folder.id]);
    assert.deepEqual(placements(decoy.key), [standby.id]);

    await invoke('files.tags', { key: item.key, tags: ['dispatch', 'keep'] });
    const fileLabels = async () => (await get('files.get', { key: item.key, folderId: folder.id })).tags;
    assert.deepEqual(new Set(await fileLabels()), new Set(['dispatch', 'keep']));
    await invoke('files.label.add', { target: { key: item.key }, label: 'reviewed' });
    assert.deepEqual(new Set(await fileLabels()), new Set(['dispatch', 'keep', 'reviewed']));
    await invoke('files.label.remove', { target: { key: item.key }, label: 'dispatch' });
    assert.deepEqual(new Set(await fileLabels()), new Set(['keep', 'reviewed']));
    await invoke('files.label.add', { target: { folderId: folder.id }, label: 'route' });
    const listing = await get('files.list', { path: 'Coverage cabinets/Outgoing' });
    assert.deepEqual(listing.folder.labels, ['route']);
    assert.deepEqual(listing.items.map(({ key, folder: path }) => [key, path]), [[item.key, 'Coverage cabinets/Outgoing']]);

    await invoke('files.rename', { key: item.key, name: 'Coverage final shipping.txt' });
    const meta = await get('files.get', { key: item.key, folderId: folder.id });
    assert.equal(meta.name, 'Coverage final shipping.txt');
    assert.equal(meta.id, item.id);
    assert.equal(meta.folderId, folder.id);
    const search = await get('files.search', { label: 'reviewed', folderId: folder.id });
    assert.deepEqual(search.items.map(({ key }) => key), [item.key]);
    const located = await get('files.locate', { query: 'zircon convoy 359' });
    assert.deepEqual(located.matches.map(({ key }) => key), [item.key]);
    // Enter from a different folder so a jump to the file's folder cannot pass as Back.
    const origin = await invoke('files.open', { folderId: standby.id });
    const originHref = '#/folders?' + new URLSearchParams({ folder: standby.id });
    expectRecordHref(fixture, origin.href, originHref);
    await waitForRecordHref(fixture, originHref);
    const opened = await invoke('files.open', { key: item.key, target: 'viewer' });
    const exact = '#/folders?' + new URLSearchParams({ folder: folder.id, item: item.key, tab: 'viewer' });
    expectRecordHref(fixture, opened.href, exact);
    await waitForRecordHref(fixture, exact);
    await waitForSavedFileTab(item.key);
    const read = await get('files.read', { key: item.key });
    assert.equal(read.key, item.key);
    assert.equal(read.text, content);
    await assert.rejects(get('files.read', { key: decoy.key }), /\[DIFM_INPUT\]/u);
    const back = await invoke('files.back');
    await waitForRecordHref(fixture, originHref);
    assert.deepEqual(back, {
      history: true,
      fallback: '#/folders?' + new URLSearchParams({ folder: folder.id, item: item.key }),
    });

    const view = await invoke('files.view');
    await invoke('files.view', { layout: 'grid', sort: 'modified', direction: 'desc' });
    const expected = { ...view, layout: 'grid', sort: 'modified', direction: 'desc' };
    assert.deepEqual(JSON.parse(sql('SELECT state FROM file_view_preferences WHERE id=1').state), expected);
    assert.deepEqual(await invoke('files.view'), expected);
    await invoke('files.view', view);

    const copy = await invoke('files.duplicate', { key: item.key });
    assert.notEqual(copy.key, item.key);
    assert.match(copy.name, /Coverage final shipping.*copy/iu);
    assert.deepEqual(placements(copy.key), [folder.id]);
    assert.equal(libraryRow(copy.id).sha256, libraryRow(item.id).sha256);
    assert.deepEqual(libraryRow(decoy.id), decoyBefore);
    assert.deepEqual(placements(decoy.key), [standby.id]);
  }));

// Observe the real AG-UI approval card without replacing the app response. Only
// the test's human half answers the card, through the same renderer bridge.
async function watchApprovals() {
  await fixture.page.evaluate(() => {
    const fetchApp = window.fetch;
    window.coverageApprovals = [];
    window.fetch = async (...args) => {
      const response = await fetchApp(...args);
      if (args[0] !== '/__difm/ag-ui' || !response.ok) return response;
      const { threadId } = JSON.parse(args[1].body);
      const reader = response.clone().body.pipeThrough(new TextDecoderStream()).getReader();
      void (async () => {
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let split;
          while ((split = buffer.indexOf('\n\n')) !== -1) {
            const line = buffer.slice(0, split).split('\n').find((row) => row.startsWith('data: '));
            buffer = buffer.slice(split + 2);
            if (!line) continue;
            const event = JSON.parse(line.slice(6));
            const card = event.name === 'difm.ext.mcp-ui' && event.value?.resource;
            if (!card?.uri?.startsWith('ui://difm/approval/')) continue;
            const plan = card._meta?.['x-jini-mcp-ui/action-plan'];
            if (!plan?.actions?.some(({ id }) => id === 'confirm')) continue;
            const exchangeId = /"__exchangeId"\s*:\s*"([a-f0-9-]{36})"/u.exec(card.text)?.[1];
            const doc = new DOMParser().parseFromString(card.text, 'text/html');
            window.coverageApprovals.push({ threadId, title: plan.title, exchangeId, text: doc.body.textContent });
          }
        }
      })().catch((error) => { window.coverageApprovalError = String(error); });
      return response;
    };
  });
}

async function reviewed(invoke, { command, input = {}, title, target, decoy, beforeDecision, decision = 'confirm' }) {
  const pending = invoke(command, input);
  // A command that completes or refuses without its promised card fails immediately.
  const card = await Promise.race([
    pending.then((output) => assert.fail(command + ' did not ask for review: ' + JSON.stringify(output))),
    (async () => {
      const handle = await fixture.page.waitForFunction(() =>
        window.coverageApprovals.shift() ?? window.coverageApprovalError ?? false, null, { timeout: 8_000 });
      try { return await handle.jsonValue(); }
      finally { await handle.dispose(); }
    })(),
  ]);
  let checkError;
  try {
    assert.equal(card.title, title);
    assert.match(card.exchangeId, /^[a-f0-9-]{36}$/u);
    assert.ok(card.text.includes(target), 'Approval card must identify ' + target);
    if (decoy) assert.ok(!card.text.includes(decoy), 'Approval card included an unrelated record');
    beforeDecision?.();
  } catch (error) { checkError = error; }
  if (card.exchangeId) {
    const receipt = await fixture.page.evaluate(({ card, decision }) => window.difm.chat.approvals.recordDecision({
      conversationId: card.threadId, answer: { __exchangeId: card.exchangeId, decision },
    }), { card, decision: checkError ? 'cancel' : decision });
    assert.deepEqual(receipt, { delivered: true });
  }
  if (checkError) {
    await pending.catch(() => {});
    throw checkError;
  }
  return pending;
}

test('Library artifacts keep exact bytes, private search scope, tags and selected task links',
  ['library.import', 'library.search', 'library.get', 'library.link', 'library.linkTask', 'library.links', 'library.tags', 'library.unlink'],
  async () => {
    await fixture.turn(async (turn) => {
      const { invoke, get } = subject(turn);
      const file = await artifact(invoke, 'Coverage invoice.txt', 'Invoice verifies café order 83.', { tags: ['inbox'] });
      const decoy = await artifact(invoke, 'Coverage invoice backup.txt', 'Backup order 49.', { tags: ['backup'] });
      const decoyBefore = libraryRow(decoy.id);
      const fetchFile = (reference) => get('library.get', { reference });
      const hit = await fetchFile(file.reference);
      assert.equal(hit.name, 'Coverage invoice.txt');
      assert.equal(hit.text, 'Invoice verifies café order 83.');
      assert.equal(hit.size, Buffer.byteLength(hit.text));
      assert.equal(await readFile(join(fixture.host.profile, 'library', libraryRow(file.id).sha256), 'utf8'), hit.text);
      assert.equal((await fetchFile(decoy.reference)).text, 'Backup order 49.');

      await invoke('library.tags', { id: file.id, tags: ['accounting', 'review'] });
      assert.deepEqual(libraryRow(file.id).tags, ['accounting', 'review']);
      const found = await get('library.search', { query: 'Coverage invoice', tag: 'accounting' });
      assert.deepEqual(found.items.map(({ reference, name }) => [reference, name]), [[file.reference, hit.name]]);
      assert.equal(found.nextOffset, null);

      const main = await invoke('task.create', { title: 'Coverage main invoice' });
      const backup = await invoke('task.create', { title: 'Coverage standby invoice' });
      const links = (id) => get('library.links', { id });
      const original = await links(file.id);
      const originalDecoy = await links(decoy.id);
      assert.equal(original.length, 1);
      assert.equal(original[0].kind, 'chat');
      assert.deepEqual(original, originalDecoy);
      const mainLink = { kind: 'task', targetId: main.id };
      const backupLink = { kind: 'task', targetId: backup.id };
      await invoke('library.link', { reference: file.reference, ...mainLink });
      await invoke('library.linkTask', { id: file.id, link: backupLink });
      assert.deepEqual((await links(file.id)).filter(({ kind }) => kind === 'task').map(({ targetId }) => targetId).sort(),
        [main.id, backup.id].sort());
      const unlink = { id: file.id, link: mainLink };
      // The card names the file and keeps the linked item's exact ID.
      await reviewed(invoke, { command: 'library.unlink', input: unlink, title: 'Remove this link?', target: main.id, decoy: decoy.id,
        beforeDecision: () => assert.equal(sql('SELECT count(*) n FROM library_links WHERE item_id=?', [file.id]).n, 3) });
      assert.deepEqual(await links(file.id), [...original, backupLink]);
      assert.deepEqual(await links(decoy.id), originalDecoy);
      assert.deepEqual(libraryRow(decoy.id), decoyBefore);
    });
    await fixture.turn(async (turn) => {
      const { get } = subject(turn);
      assert.deepEqual((await get('library.search', { query: 'Coverage invoice' })).items, []);
    });
  });

test('Files imports and organizes approved local data, changes sharing, and respects the download boundary',
  ['files.import', 'files.organize', 'files.share', 'files.download'], async () => {
    const fileName = 'Coverage packing list.txt';
    const source = join(fixture.host.profile, fileName);
    const text = 'Two crates, three straps.';
    await writeFile(source, text, { mode: 0o600 });
    await fixture.turn(async (turn) => {
      const { invoke, get } = subject(turn);
      const decoyName = 'Coverage spare envelope.txt';
      const decoy = await artifact(invoke, decoyName, 'Standby packing slip.');
      const decoyBefore = libraryRow(decoy.id);
      const folder = await invoke('files.folder.create', { name: 'Coverage packing' });
      const imported = await reviewed(invoke, { command: 'files.import', input: { paths: [source], folderId: folder.id },
        title: 'Import these files?', target: source, decoy: decoyName,
        beforeDecision: () => assert.equal(sql('SELECT id FROM library_items WHERE name=?', [fileName]), undefined) });
      assert.equal(imported.imported, 1);
      assert.deepEqual(imported.names, [fileName]);
      const [key] = imported.keys;
      const id = key.slice('library:'.length);
      assert.deepEqual(placements(key), [folder.id]);
      const row = libraryRow(id);
      assert.equal(row.name, fileName);
      assert.equal(await readFile(join(fixture.host.profile, 'library', row.sha256), 'utf8'), text);
      assert.equal(row.shared, 0);

      const path = 'Coverage packing/Room 3';
      const folders = [{ path, keys: [key] }];
      await reviewed(invoke, { command: 'files.organize', input: { folders, summary: 'Put the packing list in Room 3.' },
        title: 'Organize files?', target: fileName, decoy: decoyName,
        beforeDecision: () => assert.deepEqual(placements(key), [folder.id]) });
      const filed = await get('files.list', { path });
      assert.deepEqual(filed.items.map(({ key }) => key), [key]);
      assert.deepEqual(placements(key), [filed.folder.id]);

      await reviewed(invoke, { command: 'files.share', input: { key, shared: true }, title: 'Share this file with the assistant?',
        target: fileName, decoy: decoyName, beforeDecision: () => assert.equal(libraryRow(id).shared, 0) });
      assert.equal(libraryRow(id).shared, 1);
      assert.equal((await get('library.get', { reference: 'LIB:' + id })).text, text);

      // The browser host cannot perform the automatic desktop save, even after approval.
      await assert.rejects(reviewed(invoke, { command: 'files.download', input: { key }, title: 'Download file?',
        target: fileName, decoy: decoyName }), {
        message: JSON.stringify([{ type: 'text', text: '[DIFM_INPUT] Cannot run operation files.download. Open the desktop app to download this file directly from chat.' }]),
      });
      assert.deepEqual(libraryRow(id), { ...row, shared: 1 });
      assert.deepEqual(libraryRow(decoy.id), decoyBefore);
      assert.deepEqual(placements(decoy.key), []);
    });
  });

test('Trash preserves group-specific deletion audits, restores selected data and purges only approved records',
  ['document.delete', 'files.delete', 'files.folder.delete', 'library.delete', 'trash.list', 'trash.audit', 'trash.restore',
    'trash.purge', 'trash.empty', 'trash.retention', 'trash.setRetention'], async () => {
    const doc = randomUUID();
    const docDecoy = randomUUID();
    const docs = 'SELECT title, body FROM desktop_library_documents WHERE id=?';
    // The browser fixture cannot pick a legacy linked document from a native dialog.
    for (const [id, title] of [[doc, 'Coverage linked memo'], [docDecoy, 'Coverage linked standby']]) {
      sql('INSERT INTO desktop_library_documents (id,title,format,body) VALUES (?, ?, ?, ?)',
        [id, title, 'md', 'Synthetic linked memo body.'], 'run');
    }
    const originalDoc = sql(docs, [doc]);
    const originalDecoy = sql(docs, [docDecoy]);
    await fixture.turn(async (turn) => {
      const { invoke, get } = subject(turn);
      const findTrash = async (recordId) => {
        const rows = await get('trash.list', { query: recordId });
        assert.equal(rows.length, 1);
        assert.equal(rows[0].recordId, recordId);
        return rows[0];
      };
      const target = await artifact(invoke, 'Coverage quote.txt', 'Quote to restore.');
      const purge = await artifact(invoke, 'Coverage expired quote.txt', 'Quote to purge.');
      const decoy = await artifact(invoke, 'Coverage active quote.txt', 'Keep the active quote.');
      const decoyBefore = libraryRow(decoy.id);
      const folder = await invoke('files.folder.create', { name: 'Coverage quote archive' });
      const liveFolder = await invoke('files.folder.create', { name: 'Coverage quote current' });
      await invoke('files.move', { keys: [target.key], folderId: folder.id });
      const originalRetention = await get('trash.retention');
      assert.equal(originalRetention, 30);
      await invoke('trash.setRetention', { days: 7 });
      assert.equal(await get('trash.retention'), 7);

      await reviewed(invoke, { command: 'document.delete', input: { id: doc }, title: 'Move document to Trash?',
        target: originalDoc.title, decoy: originalDecoy.title });
      const docTrash = await findTrash(doc);
      assert.equal(docTrash.title, originalDoc.title);
      assert.equal(docTrash.kind, 'Document');
      assert.equal(docTrash.purgeAt - docTrash.deletedAt, 7 * 86_400_000);
      assert.equal(docTrash.deletedBy.actor, 'agent');
      assert.deepEqual(await get('trash.list', { query: docDecoy }), []);

      await reviewed(invoke, { command: 'files.folder.delete', input: { ids: [folder.id] }, title: 'Move folders to Trash?',
        target: folder.name, decoy: liveFolder.name, beforeDecision: () => assert.deepEqual(placements(target.key), [folder.id]) });
      const folderTrash = await findTrash(folder.id);
      assert.equal(folderTrash.title, folder.name);
      assert.equal((await get('files.list')).folders.some(({ id }) => id === folder.id), false);
      assert.equal((await get('files.get', { key: target.key })).id, target.id);
      assert.ok((await get('files.list')).folders.some(({ id }) => id === liveFolder.id));
      assert.deepEqual(await invoke('trash.restore', { ids: [folderTrash.id, docTrash.id] }),
        { completed: [folderTrash.id, docTrash.id], failed: [] });
      assert.deepEqual((await get('files.list', { folderId: folder.id })).items.map(({ key }) => key), [target.key]);
      assert.deepEqual(sql(docs, [doc]), originalDoc);
      assert.deepEqual(await get('trash.list', { query: doc }), []);

      await reviewed(invoke, { command: 'files.delete', input: { keys: [target.key] }, title: 'Move files to Trash?',
        target: target.name, decoy: decoy.name, beforeDecision: () => assert.ok(libraryRow(target.id)) });
      const removed = await findTrash(target.id);
      assert.equal(removed.title, target.name);
      assert.equal(removed.daysLeft, 7);
      const audit = await get('trash.audit', { id: removed.id });
      assert.deepEqual(audit, { id: removed.id, recordId: target.id, kind: removed.kind,
        deletedAt: removed.deletedAt, deletedBy: removed.deletedBy });
      assert.match(audit.deletedBy.operationId, /^[a-f0-9-]{36}$/u);
      assert.deepEqual(await invoke('trash.restore', { ids: [removed.id] }), { completed: [removed.id], failed: [] });
      assert.equal((await get('library.get', { reference: target.reference })).text, 'Quote to restore.');
      assert.deepEqual(await get('trash.audit', { id: removed.id }), audit);

      const trashLibrary = (file) => reviewed(invoke, { command: 'library.delete', input: { id: file.id }, title: 'Move Library item to Trash?',
        target: file.name, decoy: decoy.name, beforeDecision: () => assert.equal(libraryRow(file.id).name, file.name) });
      await trashLibrary(purge);
      const permanent = await findTrash(purge.id);
      await trashLibrary(target);
      const kept = await findTrash(target.id);
      const purged = await reviewed(invoke, { command: 'trash.purge', input: { ids: [permanent.id] },
        title: 'Delete permanently?', target: purge.name, decoy: target.name,
        beforeDecision: () => assert.ok(libraryRow(purge.id)) });
      assert.deepEqual(purged, { completed: [permanent.id], failed: [] });
      assert.equal(libraryRow(purge.id), undefined);
      assert.equal((await findTrash(target.id)).id, kept.id);

      // Keep this shared fixture's other Trash rows intact by emptying only
      // after all the entries have been accounted for.
      const remaining = await get('trash.list');
      assert.deepEqual(remaining.map(({ id }) => id), [kept.id]);
      await assert.rejects(reviewed(invoke, { command: 'trash.empty', title: 'Delete permanently?',
        target: target.name, decoy: decoy.name, decision: 'cancel' }), /\[DIFM_APPROVAL\].*declined/u);
      assert.equal((await findTrash(target.id)).id, kept.id);
      const emptied = await reviewed(invoke, { command: 'trash.empty', title: 'Delete permanently?',
        target: target.name, decoy: decoy.name });
      assert.deepEqual(emptied, { completed: [kept.id], failed: [] });
      assert.deepEqual(await get('trash.list'), []);
      assert.equal(libraryRow(target.id), undefined);
      await invoke('trash.setRetention', { days: originalRetention });
      assert.equal(await get('trash.retention'), originalRetention);
      assert.deepEqual(libraryRow(decoy.id), decoyBefore);
      assert.deepEqual(sql(docs, [docDecoy]), originalDecoy);
    });
  });

test('Media previews and applies image geometry and metadata, then undoes the exact revision',
  ['media.read', 'media.crop', 'media.rotate', 'media.resize', 'media.convert', 'media.rename', 'media.tag', 'media.undo', 'library.mediaReview'],
  async () => {
    const png = await fixture.page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 12;
      canvas.height = 8;
      const context = canvas.getContext('2d');
      context.fillStyle = '#60a5fa';
      context.fillRect(0, 0, 12, 8);
      context.fillStyle = '#facc15';
      context.fillRect(3, 2, 5, 4);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await fixture.turn(async (turn) => {
      const { invoke, get } = subject(turn);
      const item = await artifact(invoke, 'Coverage contact sheet.png', png, { encoding: 'base64', tags: ['draft'] });
      const decoy = await artifact(invoke, 'Coverage spare contact sheet.png', png, { encoding: 'base64', tags: ['backup'] });
      const decoyBefore = libraryRow(decoy.id);
      const id = item.id;
      const read = () => get('media.read', { id });
      const initial = await read();
      assert.equal(initial.id, id);
      assert.equal(initial.name, item.name);
      assert.deepEqual([initial.width, initial.height], [12, 8]);
      assert.deepEqual(initial.tags, ['draft']);
      assert.equal(initial.canUndo, false);

      async function apply(operation, args, expected) {
        const state = await read();
        const before = libraryRow(id);
        const preview = await invoke('media.' + operation, { id, revision: state.revision, ...args });
        assert.equal(preview.operation, operation);
        for (const [key, value] of Object.entries(expected)) assert.deepEqual(preview[key], value);
        assert.deepEqual(libraryRow(id), before);
        assert.equal((await read()).pending, operation);
        if (operation === 'rename') {
          assert.equal((await read()).pendingPreviewId, preview.previewId);
          await Promise.all([
            invoke('library.mediaReview', { id, previewId: preview.previewId, accept: true }),
            turn.approve(['Apply the image edit?', state.name]),
          ]);
        } else {
          await fixture.page.evaluate(async (id) => {
            const media = await window.difm.library.request({ type: 'mediaState', id });
            return window.difm.library.request({ type: 'mediaReview', id, previewId: media.preview.previewId, accept: true });
          }, id);
        }
        const current = await read();
        assert.notEqual(current.revision, state.revision);
        assert.equal(current.pending, undefined);
        assert.equal(current.canUndo, true);
        for (const [key, value] of Object.entries(expected)) assert.deepEqual(current[key], value);
        const row = libraryRow(id);
        if (operation === 'rename' || operation === 'tag') assert.equal(row.sha256, before.sha256);
        else assert.notEqual(row.sha256, before.sha256);
        assert.deepEqual(libraryRow(decoy.id), decoyBefore);
        return current;
      }

      await apply('crop', { left: 3, top: 2, width: 5, height: 4 }, { width: 5, height: 4 });
      await apply('rotate', { degrees: 90 }, { width: 4, height: 5 });
      await apply('resize', { width: 8, height: 10, fit: 'fill' }, { width: 8, height: 10 });
      await apply('convert', { format: 'jpeg' }, { name: 'Coverage contact sheet.jpg', width: 8, height: 10 });
      const jpeg = libraryRow(id);
      assert.equal(jpeg.mime, 'image/jpeg');
      const savedBytes = await readFile(join(fixture.host.profile, 'library', jpeg.sha256));
      assert.deepEqual([...savedBytes.subarray(0, 3)], [255, 216, 255]);
      await apply('rename', { name: 'Coverage handoff.jpg' }, { name: 'Coverage handoff.jpg' });
      const beforeTag = libraryRow(id);
      const tagged = await apply('tag', { tags: ['Reviewed'] }, { tags: ['draft', 'reviewed'] });
      await invoke('media.undo', { id, revision: tagged.revision });
      assert.deepEqual(libraryRow(id), beforeTag);
      assert.deepEqual((await read()).tags, ['draft']);
      assert.deepEqual(libraryRow(decoy.id), decoyBefore);
    });
  });

test('Transcription selects the installed provider but stops at the real credential boundary',
  ['library.transcriptionProviders', 'library.transcribe'], async () => {
    const audio = await fixture.page.evaluate(async () => {
      // One PCM sample in a synthetic WAV; no microphone or user audio.
      const bytes = new Uint8Array([82, 73, 70, 70, 38, 0, 0, 0, 87, 65, 86, 69, 102, 109, 116, 32, 16, 0, 0, 0,
        1, 0, 1, 0, 64, 31, 0, 0, 128, 62, 0, 0, 2, 0, 16, 0, 100, 97, 116, 97, 2, 0, 0, 0, 0, 0]);
      const names = ['Coverage dictation.wav', 'Coverage dictation standby.wav'];
      const files = names.map((name) => new File([bytes], name, { type: 'audio/wav' }));
      const dropped = await window.difm.library.drop({ files });
      if (dropped.imported !== 2) throw new Error('Could not seed the fixture recordings.');
      const listed = await window.difm.library.request({ type: 'list', filter: { query: 'Coverage dictation' } });
      const ids = names.map((name) => listed.items.find((row) => row.name === name).id);
      await window.difm.library.request({ type: 'share', id: ids[0], shared: true });
      return ids;
    });
    const [id, decoy] = audio;
    const before = libraryRow(id);
    const decoyBefore = libraryRow(decoy);
    const reference = 'LIB:' + id;
    const route = '**/__difm/ag-ui';
    const mention = (intercept) => {
      const body = intercept.request().postDataJSON();
      body.messages.at(-1).content += ' Transcribe ' + reference;
      return intercept.continue({ postData: JSON.stringify(body) });
    };
    await fixture.page.route(route, mention);
    try { await fixture.turn(async (turn) => {
      const { invoke, get } = subject(turn);
      const providers = await get('library.transcriptionProviders');
      const provider = providers.find((row) => row.id === 'deepgram-transcription');
      assert.deepEqual(provider, { id: 'deepgram-transcription', name: 'Deepgram Transcription', maxBytes: 104_857_600,
        origin: 'https://api.deepgram.com', credentialTarget: 'api-key', connected: false });
      await assert.rejects(invoke('library.transcribe', { reference, provider: provider.id }),
        /\[DIFM_HUMAN_REQUIRED\]/u);
      assert.deepEqual(libraryRow(id), before);
      assert.deepEqual(libraryRow(decoy), decoyBefore);
      assert.equal(sql("SELECT count(*) AS n FROM library_items WHERE name LIKE 'Coverage dictation%transcript%.vtt'").n, 0);
    }); } finally { await fixture.page.unroute(route, mention); }
  });
