// Copies the run's local trace.sqlite into the case artifacts and reads the stored cause behind each visible ERR- id.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { errorMessage } from './redact.mjs';

const errorIds = /\bERR(?:-[0-9A-F]{4}){4}\b/gu;
// The app commits trace rows about once a second; wait out one batch before the snapshot.
const batchMs = 1500;

/** Snapshot with SQLite's backup API (a live WAL file must not be copied byte by byte), then look up causes. */
export async function traceCauses({ dataDir, directory, text, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
  const ids = [...new Set(text.match(errorIds) ?? [])];
  // A missing or unreadable store must not cost the case its trace.md.
  try {
    return await readCauses({ file: path.join(dataDir, 'trace.sqlite'), directory, ids, wait });
  } catch (error) {
    return { ids, causes: new Map(), snapshot: undefined, failure: errorMessage(error) };
  }
}

async function readCauses({ file, directory, ids, wait }) {
  if (!existsSync(file)) return { ids, causes: new Map(), snapshot: undefined };
  await wait(batchMs);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const snapshot = path.join(directory, 'trace.sqlite');
  const source = new DatabaseSync(file, { readOnly: true });
  try {
    source.exec('PRAGMA busy_timeout = 3000');
    await backup(source, snapshot);
  } finally { source.close(); }
  const copy = new DatabaseSync(snapshot, { readOnly: true });
  try {
    const read = copy.prepare('SELECT operation, message, stack, synthetic FROM errors WHERE error_id = ? ORDER BY occurred_at DESC LIMIT 1');
    return { ids, snapshot, causes: new Map(ids.flatMap((id) => {
      const row = read.get(id);
      return row ? [[id, { ...row, synthetic: row.synthetic === 1 }]] : [];
    })) };
  } finally { copy.close(); }
}

/** trace.md lines: each ERR id with its stored operation, message and first stack frames. */
export function causeLines({ ids, causes, snapshot, failure }, safe) {
  if (failure) return [`trace.sqlite could not be read: ${safe(failure)}`, ''];
  if (!ids.length) return ['No error IDs appear in this trace.', ''];
  if (!snapshot) return ['No trace.sqlite in the run data, so no stored causes.', ''];
  return ids.flatMap((id) => {
    const cause = causes.get(id);
    if (!cause) return [`- ${id}: cause unavailable in trace.sqlite`];
    const frames = String(cause.stack ?? '').split('\n').filter((line) => /^\s+at |^Caused by:/u.test(line)).slice(0, 6);
    return [`- ${id} · ${cause.operation}${cause.synthetic ? ' · synthetic incident' : ''}: ${safe(cause.message)}`,
      ...frames.map((line) => '    ' + safe(line.trim()))];
  }).concat('');
}
