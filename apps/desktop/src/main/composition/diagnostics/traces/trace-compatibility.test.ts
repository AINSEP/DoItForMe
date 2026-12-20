import { deepStrictEqual, match, strictEqual } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createDiagnostics } from '../index.ts';

const incidentId = 'ERR-AAAA-BBBB-CCCC-DDDD';
const reader = fileURLToPath(new URL('../../../../../../../development/scripts/trace-cause.mjs', import.meta.url));

function writeLegacyFixture(file: string) {
  using db = new DatabaseSync(file);
  // Only the historical table queried by trace-cause, with entirely synthetic rows.
  db.exec(`CREATE TABLE trace_errors (
    error_id TEXT PRIMARY KEY, at INTEGER NOT NULL, operation TEXT NOT NULL, trace_id TEXT, span_id TEXT,
    level TEXT, label TEXT, message TEXT NOT NULL, stack TEXT, synthetic INTEGER NOT NULL DEFAULT 0
  ) STRICT;`);
  const insert = db.prepare('INSERT INTO trace_errors (error_id, at, operation, message, stack, synthetic) VALUES (?, ?, ?, ?, ?, ?)');
  insert.run(incidentId, 0, 'deck.get', 'fixture cause', 'Error: fixture cause\n    at fixture', 0);
  insert.run('ERR-1111-2222-3333-4444', 0, 'deck.save', 'fixture placeholder', null, 1);
}

function readCause(where: string, id: string) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [reader, where, id], { encoding: 'utf8' });
  return { status, stdout, stderr };
}

test('the legacy CLI reads stored and missing causes from an untouched traces.db', async (t) => {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-legacy-trace-'));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  const file = path.join(userData, 'traces.db');
  writeLegacyFixture(file);
  const before = readFileSync(file);

  const diagnostics = await createDiagnostics({ userData, version: '0.0.0', isPackaged: false, env: { DIFM_AI_TRACE: '1' } });
  try {
    diagnostics.record({ operation: 'deck.get', error: new Error('new trace fixture') });
  } finally { await diagnostics.closeTraces(); }
  strictEqual(diagnostics.traceFile, path.join(userData, 'trace.sqlite'));

  deepStrictEqual(readCause(userData, incidentId), {
    status: 0, stderr: '',
    stdout: `${incidentId} · deck.get · 1970-01-01T00:00:00.000Z\nError: fixture cause\n    at fixture\n`,
  });
  deepStrictEqual(readCause(file, 'ERR-1111-2222-3333-4444'), {
    status: 0, stderr: '',
    stdout: 'ERR-1111-2222-3333-4444 · deck.save · 1970-01-01T00:00:00.000Z · synthetic incident\nfixture placeholder\n',
  });
  const missing = readCause(file, 'ERR-0000-0000-0000-0000');
  strictEqual(missing.status, 1);
  strictEqual(missing.stderr, '');
  match(missing.stdout, /cause unavailable/u);
  deepStrictEqual(readFileSync(file), before);
});

test('the diagnostics tree contains no legacy trace writer or worker', () => {
  // The desktop build compiles every main-process TS file, even without an import.
  const directory = path.dirname(fileURLToPath(import.meta.url));
  for (const extension of ['ts', 'js']) {
    for (const name of ['db', 'port', 'rows', 'schema', 'store', 'worker']) {
      const file = `trace-${name}.${extension}`;
      strictEqual(existsSync(path.join(directory, file)), false, `retired module still present: ${file}`);
    }
  }
});
