import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { bindEmbeddedEditors } from '../adapters/views/embedded.ts';
import { exportChatDocument } from '../tools/views/embedded-tools.ts';

const officeId = '11111111-1111-4111-8111-111111111111';

function documents(test: TestContext) {
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  const unused = () => assert.fail('Unexpected port call');
  return bindEmbeddedEditors({
    db, changed: () => {}, store: { get: unused, list: unused },
    files: { read: unused, validateDocx: unused },
    requireLibraryItem: unused, findLibraryItem: unused,
    officeDocuments: { openWorkbook: unused, emptyWorksheet: unused, originalWorkbook: unused },
    notes: { get: unused, update: unused, changed: unused, text: unused, image: unused },
    bindOfficeCatalog: () => ({
      block: () => ({ key: 'item', title: 'Item', component: 'Document' }),
      ensure: unused, get: unused, find: unused, touch: () => {}, request: unused, createDocument: unused,
    }),
  });
}

/** An export by the assistant, with the open editor reporting `live` when there is one. */
function assistantExport(editors: ReturnType<typeof documents>, live?: { dirty: boolean; owned: boolean }) {
  const snapshot = { html: '<p>Typed</p>', revision: 9, storedRevision: 1, dirty: Boolean(live?.dirty) };
  const ports = {
    editors: Object.assign(Object.create(editors) as typeof editors, {
      findOfficeItem: () => ({}), officeItem: () => ({ kind: 'Document', trashed: false, title: 'Item' }),
    }),
    store: {}, officeSession: { ownsDraft: () => Boolean(live?.owned) },
    saveExports: async () => assert.fail('Nothing may be saved'),
  };
  const scope = { libraryChatId: 'chat', activeOfficeId: officeId,
    ...(live && { liveDocument: async () => snapshot, saveLiveDocument: async () => assert.fail('Another person’s typing is not the run’s to save') }) };
  return exportChatDocument(ports as never, { officeId, format: 'pdf' }, scope as never, new AbortController().signal);
}

it('keeps every assistant edit of a saved document as a suggestion, and export refuses until it is reviewed', async (test) => {
  const editors = documents(test);
  const address = { id: officeId };
  const first = await editors.execute({ address, revision: 1, ai: true, patch: { op: 'doc.insert', markdown: 'One' } });
  const second = await editors.execute({ address, revision: first.revision, ai: true, patch: { op: 'doc.replace_text', find: 'One', replace: 'Two' } });
  assert.deepEqual([first.pending, second.pending], [1, 2]);
  await assert.rejects(assistantExport(editors), /review pending suggestions before exporting/u);
});

it('refuses to export over unsaved typing that this run did not make', async (test) => {
  await assert.rejects(assistantExport(documents(test), { dirty: true, owned: false }), /Ask the owner to save them before exporting/u);
});
