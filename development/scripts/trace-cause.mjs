// Usage: node development/scripts/trace-cause.mjs <data folder or traces.db> ERR-XXXX-XXXX-XXXX-XXXX
// Prints the redacted cause the app stored on this device for a shared error ID. Read-only.
import { statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [where, errorId] = process.argv.slice(2);
if (!where || !/^ERR(?:-[0-9A-F]{4}){4}$/u.test(errorId ?? '')) {
  console.error('Usage: node development/scripts/trace-cause.mjs <data folder or traces.db> ERR-XXXX-XXXX-XXXX-XXXX');
  process.exit(2);
}
const file = statSync(where).isDirectory() ? path.join(where, 'traces.db') : where;
const db = new DatabaseSync(file, { readOnly: true });
try {
  const row = db.prepare('SELECT at, operation, message, stack, synthetic FROM trace_errors WHERE error_id = ?').get(errorId);
  if (!row) {
    console.log(`${errorId}: cause unavailable (not in ${path.basename(file)}; it keeps 7 days).`);
    process.exitCode = 1;
  } else {
    console.log(`${errorId} · ${row.operation} · ${new Date(Number(row.at)).toISOString()}${row.synthetic ? ' · synthetic incident' : ''}`);
    console.log(row.stack ?? row.message);
  }
} finally { db.close(); }
