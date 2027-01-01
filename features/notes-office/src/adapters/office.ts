import { StaleInverseError } from '@difm/commands';
import { officeFileKind, officeTitleLimit, type Note, type OfficeCommand, type OfficeItem, type OfficeKind, type OfficeLibraryPort } from '@difm/contracts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { DesktopNotes } from '../core/service.js';

type Row = Omit<OfficeItem, 'reference' | 'trashed' | 'quickNote'> & { resource: string; reference: string | null; trashed: number; quick_note: number };
type Sheet = { kind: 'Spreadsheet' };
type Content<S extends Sheet> = { kind: 'Document'; html: string } | S;
type Ports<S extends Sheet> = {
  db: DatabaseSync; library: OfficeLibraryPort; notes: DesktopNotes;
  engine: { open(key: string, content: Content<S>, revision: number | null): unknown };
  changed: () => void;
  fromMarkdown: (markdown: string) => string;
  toMarkdown: (html: string) => string;
  emptySpreadsheet: () => S;
};
type ReadContent<S extends Sheet> = (id: string) => Promise<{ content: Content<S>; pending: number }>;
export type OfficeBlock = { key: string; component: OfficeKind; title: string; reference?: string };

function migrate(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS office_items (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, resource TEXT NOT NULL UNIQUE,
    reference TEXT, quick_note INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
    trashed INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, opened INTEGER NOT NULL DEFAULT 0
  ) STRICT;`);
  db.exec(`INSERT OR IGNORE INTO office_items (id,kind,title,resource,reference,quick_note,updated)
    SELECT id,'Document',substr(title,1,160),'Document:NOTE:'||id,'NOTE:'||id,1,updated_at FROM notes;
    INSERT OR IGNORE INTO office_items (id,kind,title,resource,reference,quick_note,updated)
    SELECT id,'Document',substr(title,1,160),'Document:DOC:'||id,'DOC:'||id,0,0
    FROM desktop_library_documents WHERE body IS NOT NULL;`);
}

function summary(row: Row): OfficeItem {
  const { resource: _resource, reference, trashed, quick_note, ...metadata } = row;
  return { ...metadata, reference: reference ?? undefined, trashed: Boolean(trashed), quickNote: Boolean(quick_note) };
}

function records(db: DatabaseSync) {
  const byId = db.prepare('SELECT * FROM office_items WHERE id=?');
  const byKey = db.prepare('SELECT * FROM office_items WHERE resource=?');
  const insert = db.prepare('INSERT OR IGNORE INTO office_items (id,kind,title,resource,reference,quick_note,updated) VALUES (?,?,?,?,?,?,?)');
  const noteTitle = db.prepare('SELECT title FROM notes WHERE id=?');
  const adoptNote = db.prepare(`INSERT OR IGNORE INTO office_items (id,kind,title,resource,reference,quick_note,updated)
    SELECT id,'Document',substr(title,1,160),'Document:NOTE:'||id,'NOTE:'||id,1,updated_at FROM notes WHERE id=?`);
  const stored = (id: string) => {
    const row = byId.get(id) as Row | undefined;
    // A note saved on its own has no item until something lists documents, yet its page is opened by ID.
    if (row || !adoptNote.run(id).changes) return row;
    return byId.get(id) as Row;
  };
  // A quick note can be renamed on the Notes page, which leaves the title stored here behind.
  const find = (id: string) => {
    const row = stored(id);
    const note = row?.quick_note ? noteTitle.get(id) as { title: string } | undefined : undefined;
    return row && note ? { ...row, title: note.title } : row;
  };
  const get = (id: string) => {
    const row = find(id);
    if (!row) throw new Error('This Office item is unavailable.');
    return row;
  };
  const ensure = ({ key, component, title, reference }: OfficeBlock, id: string = randomUUID(), quick = false) => {
    insert.run(id, component, title.slice(0, officeTitleLimit), key, reference ?? null, Number(quick), Date.now());
    return byKey.get(key) as Row;
  };
  const list = (input: Extract<OfficeCommand, { type: 'list' }>) =>
    (db.prepare(`SELECT o.*, n.revision AS noteRevision FROM office_items o
      LEFT JOIN notes n ON n.id = o.id AND o.quick_note = 1
      WHERE o.kind=? AND o.trashed=? AND instr(lower(o.title),lower(?))>0
      ORDER BY max(o.updated,o.opened) DESC,o.title COLLATE NOCASE,o.id`).all(input.kind, Number(input.trash ?? false), input.search ?? '') as Row[]).map(summary);
  return { get, find, ensure, list };
}

function admitLibrary(ports: Pick<Ports<Sheet>, 'library'>, record: ReturnType<typeof records>, id: string) {
  const item = ports.library.get({ id });
  const component = item && officeFileKind(item);
  if (!item || !component) throw new Error('Choose a DOCX, XLSX, or CSV file.');
  const reference = `LIB:${id}`;
  return record.ensure({ key: `${component}:${reference}`, reference, title: item.name, component }, id);
}

function seedLibrary(ports: Pick<Ports<Sheet>, 'library'>, record: ReturnType<typeof records>) {
  let offset = 0;
  for (;;) {
    const { items, more } = ports.library.list({ kinds: ['document', 'other'], offset, limit: 100 });
    for (const item of items) if (officeFileKind(item)) admitLibrary(ports, record, item.id);
    if (!more || !items.length) return;
    offset += items.length;
  }
}

function noteName(ports: Pick<Ports<Sheet>, 'notes'>, row: Row, title: string) {
  if (!row.quick_note) return;
  const { updatedAt: _updated, ...note } = ports.notes.notes.get({ id: row.id });
  if (note.title !== title) ports.notes.mutate({ ...note, title, operation: 'update' });
}

function createQuickNote<S extends Sheet>({ notes, toMarkdown }: Ports<S>, title: string, content: Content<S>, copy?: Note) {
  const body = content.kind === 'Document' ? toMarkdown(content.html) : '';
  return notes.create({ title, body, tags: copy?.tags ?? [], links: copy?.links ?? [] });
}

function lifecycle<S extends Sheet>(ports: Ports<S>, record: ReturnType<typeof records>) {
  const { db, engine, changed } = ports;
  const blank = (kind: OfficeKind): Content<S> => kind === 'Document' ? { kind, html: '<p></p>' } : ports.emptySpreadsheet();
  const create = (input: Extract<OfficeCommand, { type: 'create' }>, content = blank(input.kind), copy?: Note) => {
    const quick = input.kind === 'Document' && Boolean(input.quickNote);
    const note = quick ? createQuickNote(ports, input.title, content, copy) : undefined;
    const id = note?.id ?? randomUUID();
    const reference = note && `NOTE:${id}`;
    const key = reference ? `Document:${reference}` : `Office:${id}`;
    const row = record.ensure({ key, component: input.kind, title: input.title, reference }, id, quick);
    engine.open(key, content, note?.revision ?? null);
    changed();
    return summary(row);
  };
  const open = (id: string) => {
    const row = record.get(id);
    if (row.trashed) throw new Error('Restore this item from Office Trash to open it.');
    db.prepare('UPDATE office_items SET opened=? WHERE id=?').run(Date.now(), id);
    return summary(record.get(id));
  };
  const update = (input: Extract<OfficeCommand, { type: 'trash' | 'rename' }>) => {
    const row = record.get(input.id);
    if (row.revision !== input.revision) throw new StaleInverseError('This item changed. Refresh its details and try again.');
    const title = input.type === 'rename' ? input.title : row.title;
    const trash = input.type === 'trash' ? Number(input.trashed) : row.trashed;
    if (input.type === 'rename') noteName(ports, row, title);
    const result = db.prepare('UPDATE office_items SET title=?,trashed=?,revision=revision+1,updated=? WHERE id=? AND revision=?')
      .run(title, trash, Date.now(), row.id, row.revision);
    if (!result.changes) throw new StaleInverseError('This item changed. Refresh its details and try again.');
    changed();
    return summary(record.get(row.id));
  };
  return { create, open, update };
}

export function bindOfficeCatalog<S extends Sheet>(ports: Ports<S>) {
  migrate(ports.db);
  const record = records(ports.db);
  const life = lifecycle(ports, record);
  const block = (id: string): OfficeBlock => {
    const row = record.get(id);
    if (row.trashed) throw new Error('Restore this item from Office Trash to open it.');
    return { key: row.resource, title: row.title, component: row.kind, reference: row.reference ?? undefined };
  };
  const ensure = (value: OfficeBlock) => {
    const id = value.reference?.split(':')[1];
    const quick = value.reference?.startsWith('NOTE:') === true;
    return summary(record.ensure(value, id, quick));
  };
  const duplicate = async ({ id, revision }: Extract<OfficeCommand, { type: 'duplicate' }>, content: ReadContent<S>) => {
    const source = record.get(id);
    if (source.revision !== revision) throw new StaleInverseError('Refresh the list before duplicating.');
    const state = await content(id);
    if (state.pending) throw new Error('Accept or undo the suggestions before duplicating.');
    if (record.get(id).revision !== revision) throw new StaleInverseError('Refresh the list before duplicating.');
    const copy = source.quick_note ? ports.notes.notes.get({ id }) : undefined;
    return life.create({ type: 'create', kind: source.kind, title: `${source.title.slice(0, officeTitleLimit - 7)} (copy)`, quickNote: Boolean(copy) }, state.content, copy);
  };
  const request = async (input: OfficeCommand, content: ReadContent<S>) => {
    switch (input.type) {
      case 'list':
        migrate(ports.db);
        seedLibrary(ports, record);
        return record.list(input);
      case 'create': return life.create(input);
      case 'library': return life.open(admitLibrary(ports, record, input.id).id);
      case 'open': return life.open(input.id);
      case 'rename':
      case 'trash': return life.update(input);
      case 'duplicate': return duplicate(input, content);
    }
  };
  const touch = (key: string) => ports.db.prepare('UPDATE office_items SET updated=? WHERE resource=?').run(Date.now(), key);
  return { block, ensure, request, touch,
    createDocument: (title: string, markdown: string, quickNote?: boolean) => life.create({ type: 'create', kind: 'Document', title, quickNote },
      { kind: 'Document', html: ports.fromMarkdown(markdown) }),
    get: (id: string) => summary(record.get(id)),
    find: (id: string) => { const row = record.find(id); return row && summary(row); },
  };
}
