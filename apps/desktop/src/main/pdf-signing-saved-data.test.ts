import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';
import type { LibraryItem } from '@difm/contracts';
import { limitPdfFiles } from '@difm/documents';
import { createPdfLibrary } from '@jini-ai/office/pdf/signing';
import { PDFDocument } from 'pdf-lib';
import { wirePdf } from './composition/slices/documents.ts';

/**
 * Rows the app's own signing store wrote before the PDF engine moved to Jini: a draft with fields, a saved
 * appearance and audit entries, all made up. A newer signing service must read them without touching them.
 */
type Row = Record<string, SQLInputValue>;
const saved = JSON.parse(readFileSync(new URL('./fixtures/pdf-signing-saved.json', import.meta.url), 'utf8')) as {
  schema: string[]; sources: string[]; drafts: Row[]; appearance: Row[]; audit: Row[];
};
const unfinished = saved.sources[0]!;
const tables = { drafts: 'pdf_signing_drafts', appearance: 'pdf_signing_appearance', audit: 'pdf_signing_audit' } as const;

function insert(db: DatabaseSync, table: string, row: Row) {
  db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`)
    .run(...Object.values(row));
}

function savedDatabase() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE library_items (id TEXT PRIMARY KEY) STRICT; CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT) STRICT');
  for (const statement of saved.schema) db.exec(statement);
  for (const id of saved.sources) db.prepare('INSERT INTO library_items VALUES (?)').run(id);
  for (const [key, table] of Object.entries(tables)) for (const row of saved[key as keyof typeof tables]) insert(db, table, row);
  return db;
}

const rows = (db: DatabaseSync) => Object.fromEntries(Object.entries(tables)
  .map(([key, table]) => [key, db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map((row) => ({ ...row }))]));
const schema = (db: DatabaseSync) => db.prepare("SELECT sql FROM sqlite_master WHERE name LIKE 'pdf_signing_%' AND sql IS NOT NULL ORDER BY name")
  .all().map(({ sql }) => sql);

async function sourcePdfs(db: DatabaseSync) {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const bytes = await doc.save();
  const files = new Map<string, { item: LibraryItem; bytes: Uint8Array }>();
  const put = (id: string, name: string, content: Uint8Array, source: string) => {
    const item: LibraryItem = { id, kind: 'document', mime: 'application/pdf', name, size: content.length, source, tags: [],
      sha256: createHash('sha256').update(content).digest('hex'), created: '2026-12-01T00:00:00.000Z', shared: false };
    files.set(id, { item, bytes: content });
    return item;
  };
  for (const id of saved.sources) put(id, 'Agreement.pdf', bytes, 'import');
  return createPdfLibrary({ library: limitPdfFiles({
    get: ({ id }) => files.get(id)?.item,
    list: () => ({ items: [...files.values()].map(({ item }) => item), more: false }),
    read: async ({ sha256 }) => [...files.values()].find(({ item }) => item.sha256 === sha256)!.bytes,
    save: async (input, onInsert) => {
      const item = put(input.id ?? randomUUID(), input.name, input.bytes, input.source);
      db.prepare('INSERT INTO library_items VALUES (?)').run(item.id);
      onInsert?.(item);
      return item;
    },
    saveBatch: async () => [], rename: async () => { throw new Error('Unused.'); }, share: async () => {},
  }) });
}

test('signing data saved before the Jini swap reads back unchanged and can be finished', async (t) => {
  const db = savedDatabase();
  t.after(() => db.close());
  const library = await sourcePdfs(db);
  const before = rows(db);
  const open = () => wirePdf({ db, library, publishChange: () => {}, systemLocale: () => 'en-US' }).signing;

  for (const signing of [open(), open()]) {
    const { draft, saved: appearance } = signing.state({ id: unfinished });
    assert.deepEqual(draft, JSON.parse(before.drafts!.find((row) => row.source_id === unfinished)!.data as string));
    assert.deepEqual(appearance, JSON.parse(before.appearance![0]!.appearance as string));
    assert.deepEqual(rows(db), before);
    assert.deepEqual(schema(db), saved.schema);
  }

  const signing = open();
  const { draft } = signing.state({ id: unfinished });
  const pending = draft.fields.find((field) => !field.value)!;
  const applied = await signing.update({ id: unfinished, revision: draft.revision,
    change: { action: 'apply', fieldId: pending.id, text: 'Riverside' } });
  const finished = await signing.finish({ id: unfinished, revision: applied.revision }, 'user');

  assert.ok(finished.signedCopy);
  const after = rows(db);
  assert.deepEqual(after.appearance, before.appearance);
  assert.deepEqual(after.audit!.slice(0, before.audit!.length), before.audit);
  assert.equal(after.audit!.length, before.audit!.length + 1);
  assert.deepEqual(after.drafts!.filter((row) => row.source_id !== unfinished), before.drafts!.filter((row) => row.source_id !== unfinished));
});
