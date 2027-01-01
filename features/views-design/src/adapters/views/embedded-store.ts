import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';
import type { EmbeddedContent, EditorSnapshot } from '@difm/contracts';
import type { ViewFailure } from '../../core/ports.ts';

/** `text` is the stored form of `content`, kept so an edit never serializes the old content again. */
type State = { content: EmbeddedContent; text: string; revision: number; pending: number; sourceRevision: number | null };
type Row = { content: string; revision: number; pending: number; source_revision: number | null };
type Log = { seq: number; revision: number; label: string; before: string; before_pending: number };
export type Commit = { key: string; state: State; next: EmbeddedContent; nextText?: string; pending: number; label: string;
  sync?: () => number | null; undo?: Log; log?: boolean; reset?: boolean };

function toSnapshot(title: string, state: State, entry?: Pick<Log, 'label'>): EditorSnapshot {
  return { ...state.content, title, revision: state.revision, pending: state.pending, canUndo: Boolean(entry), latestEdit: entry?.label };
}

function migrate(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS embedded_editors (
    key TEXT PRIMARY KEY, content TEXT NOT NULL, revision INTEGER NOT NULL,
    pending INTEGER NOT NULL, source_revision INTEGER
  ) STRICT;
  CREATE TABLE IF NOT EXISTS embedded_editor_log (
    seq INTEGER PRIMARY KEY, key TEXT NOT NULL REFERENCES embedded_editors(key), revision INTEGER NOT NULL,
    label TEXT NOT NULL, before TEXT NOT NULL, before_pending INTEGER NOT NULL, undone INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX IF NOT EXISTS embedded_editor_undo ON embedded_editor_log(key, undone, seq DESC);`);
}

function bindOpen(db: DatabaseSync) {
  const select = db.prepare('SELECT * FROM embedded_editors WHERE key = ?');
  const insert = db.prepare('INSERT OR IGNORE INTO embedded_editors VALUES (?, ?, 1, 0, ?)');
  const get = (key: string): State | undefined => {
    const row = select.get(key) as Row | undefined;
    if (row) return { content: JSON.parse(row.content) as EmbeddedContent, text: row.content, revision: row.revision, pending: row.pending, sourceRevision: row.source_revision };
  };
  const open = (key: string, content: EmbeddedContent, sourceRevision: number | null) => {
    const text = JSON.stringify(content);
    // Another open may have finished while this import was loading. Only the winner owns the initial state.
    if (!insert.run(key, text, sourceRevision).changes) return get(key)!;
    return { content, text, revision: 1, pending: 0, sourceRevision };
  };
  return { get, open };
}

export function bindEditorStore(db: DatabaseSync, changed: () => void, report?: ViewFailure) {
  migrate(db);
  const update = db.prepare('UPDATE embedded_editors SET content = ?, revision = revision + 1, pending = ?, source_revision = ? WHERE key = ? AND revision = ?');
  const log = db.prepare('INSERT INTO embedded_editor_log (key, revision, label, before, before_pending) VALUES (?, ?, ?, ?, ?)');
  const undo = db.prepare('UPDATE embedded_editor_log SET undone = 1 WHERE seq = ?');
  const reset = db.prepare('UPDATE embedded_editor_log SET undone = 1 WHERE key = ? AND undone = 0');
  // A snapshot needs only the label. Reading 'before' materializes the entire previous workbook.
  const latestLabel = db.prepare('SELECT label FROM embedded_editor_log WHERE key = ? AND undone = 0 ORDER BY seq DESC LIMIT 1');
  const latest = (key: string) => db.prepare('SELECT seq, revision, label, before, before_pending FROM embedded_editor_log WHERE key = ? AND undone = 0 ORDER BY seq DESC LIMIT 1').get(key) as Log | undefined;
  const accepted = db.prepare('SELECT before FROM embedded_editor_log WHERE key = ? AND undone = 0 ORDER BY seq DESC LIMIT 1 OFFSET ?');
  const pending = db.prepare('SELECT label FROM embedded_editor_log WHERE key = ? AND undone = 0 ORDER BY seq DESC LIMIT ?');
  const acceptedContent = (key: string, state: State): EmbeddedContent => {
    if (!state.pending) return state.content;
    const row = accepted.get(key, state.pending - 1);
    if (!row) throw new Error('The accepted editor revision is unavailable.');
    return JSON.parse(String(row.before)) as EmbeddedContent;
  };
  const { get, open } = bindOpen(db);
  const commit = (input: Commit, beforeNotify?: (saved: State) => void) => {
    let saved: State;
    try { transaction(db, () => { saved = write(input); }); }
    catch (error) { report?.({ operation: 'views.editor.persist', error }); throw error; }
    beforeNotify?.(saved!);
    changed();
    return saved!;
  };
  // Returns what was written: reading it back would parse the whole workbook again.
  const write = (input: Commit): State => {
    const { key, state, next, nextText: text = JSON.stringify(next), pending, label, sync, log: record = true } = input;
    if (Buffer.byteLength(text) > 16 * 1024 * 1024) throw new Error('The embedded editor exceeds its storage limit.');
    const result = update.run(text, pending, state.sourceRevision, key, state.revision);
    if (!result.changes) throw new Error('The editor changed. Reload its current revision and retry.');
    const sourceRevision = sync ? sync() : state.sourceRevision;
    if (sync) db.prepare('UPDATE embedded_editors SET source_revision = ? WHERE key = ?').run(sourceRevision, key);
    if (input.reset) reset.run(key);
    else if (input.undo) undo.run(input.undo.seq);
    else if (record) log.run(key, state.revision + 1, label, state.text, state.pending);
    return { content: next, text, revision: state.revision + 1, pending, sourceRevision };
  };
  return { get, open, latest, acceptedContent, snapshot: (key: string, title: string, state: State) => toSnapshot(title, state, latestLabel.get(key) as Pick<Log, 'label'> | undefined), commit,
    pendingEdits: (key: string, count: number) => pending.all(key, count).map(({ label }) => String(label)).reverse(),
  };
}

export type EditorStore = ReturnType<typeof bindEditorStore>;
