import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { officeDocumentReference } from './db.mjs';

test('references only a unique active Office document with the exact requested title', async (t) => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'difm-doc-reference-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const db = new DatabaseSync(path.join(dataDir, 'app.db'));
  try {
    db.exec('CREATE TABLE office_items (id TEXT, kind TEXT, title TEXT, trashed INTEGER)');
    const insert = db.prepare('INSERT INTO office_items VALUES (?, ?, ?, ?)');
    const title = "Ada's kiln handoff";
    const id = '12345678-1234-4234-8234-123456789abc';
    const reference = () => officeDocumentReference({ dataDir, title });
    insert.run('sheet', 'Spreadsheet', title, 0);
    insert.run('trashed', 'Document', title, 1);
    insert.run('similar', 'Document', title + ' copy', 0);
    assert.throws(reference, /Expected exactly one active Office document/);
    insert.run(id, 'Document', title, 0);
    assert.equal(reference(), 'DOC:' + id);
    insert.run('duplicate', 'Document', title, 0);
    assert.throws(reference, /Expected exactly one active Office document/);
  } finally {
    db.close();
  }
});
