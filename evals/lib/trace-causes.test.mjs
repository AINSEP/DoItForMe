import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { causeLines, traceCauses } from './trace-causes.mjs';

const noWait = async () => undefined;

test('trace.md shows the stored cause for each visible error ID and says when one is missing', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'difm-trace-causes-'));
  try {
    const dataDir = path.join(root, 'data');
    const directory = path.join(root, 'trace');
    mkdirSync(dataDir, { recursive: true });
    const db = new DatabaseSync(path.join(dataDir, 'traces.db'));
    db.exec(`PRAGMA journal_mode = WAL; CREATE TABLE trace_errors (error_id TEXT PRIMARY KEY, at INTEGER, operation TEXT, message TEXT, stack TEXT, synthetic INTEGER)`);
    db.prepare('INSERT INTO trace_errors VALUES (?, 1, ?, ?, ?, 0)').run('ERR-AAAA-BBBB-CCCC-DDDD', 'deck.get', 'column index out of range',
      'Error: column index out of range\n    at SlideStore.get (store.ts:29:12)');
    const stored = await traceCauses({ dataDir, directory, wait: noWait, text: 'deck.get failed (ERR-AAAA-BBBB-CCCC-DDDD); memory.delete failed (ERR-1111-2222-3333-4444)' });
    db.close();
    deepStrictEqual(stored.ids, ['ERR-AAAA-BBBB-CCCC-DDDD', 'ERR-1111-2222-3333-4444']);
    ok(stored.snapshot?.endsWith(path.join('trace', 'traces.db')), 'the store is copied into the case artifacts');
    const lines = causeLines(stored, (value) => value);
    strictEqual(lines[0], '- ERR-AAAA-BBBB-CCCC-DDDD · deck.get: column index out of range');
    strictEqual(lines[1], '    at SlideStore.get (store.ts:29:12)');
    strictEqual(lines[2], '- ERR-1111-2222-3333-4444: cause unavailable in traces.db');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a run without traces.db still writes its trace', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'difm-trace-causes-'));
  try {
    const stored = await traceCauses({ dataDir: root, directory: path.join(root, 'trace'), wait: noWait, text: 'ERR-AAAA-BBBB-CCCC-DDDD' });
    deepStrictEqual(causeLines(stored, (value) => value), ['No traces.db in the run data, so no stored causes.', '']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('trace.md marks a synthetic incident so it is not read as a real failure', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'difm-trace-causes-'));
  try {
    const dataDir = path.join(root, 'data');
    const directory = path.join(root, 'trace');
    mkdirSync(dataDir, { recursive: true });
    const db = new DatabaseSync(path.join(dataDir, 'traces.db'));
    db.exec(`CREATE TABLE trace_errors (error_id TEXT PRIMARY KEY, at INTEGER, operation TEXT, message TEXT, stack TEXT, synthetic INTEGER)`);
    db.prepare('INSERT INTO trace_errors VALUES (?, 1, ?, ?, ?, ?)').run('ERR-AAAA-BBBB-CCCC-DDDD', 'deck.get', 'injected fault', '', 1);
    db.prepare('INSERT INTO trace_errors VALUES (?, 2, ?, ?, ?, ?)').run('ERR-1111-2222-3333-4444', 'memory.delete', 'no such row', '', 0);
    const stored = await traceCauses({ dataDir, directory, wait: noWait, text: 'ERR-AAAA-BBBB-CCCC-DDDD and ERR-1111-2222-3333-4444' });
    db.close();
    const lines = causeLines(stored, (value) => value);
    strictEqual(lines[0], '- ERR-AAAA-BBBB-CCCC-DDDD · deck.get · synthetic incident: injected fault');
    strictEqual(lines[1], '- ERR-1111-2222-3333-4444 · memory.delete: no such row');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
