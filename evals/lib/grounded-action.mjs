// Discovery should lead to one grounded action: the record is read, then written once, within a few calls.
import { query } from './db.mjs';
import { readToolEvents, uniqueToolCalls } from './invoke-metrics.mjs';

/** The assistant's finished commands since the turn began, as the app itself recorded them. */
function assistantCommands({ dataDir, since }) {
  return query({ dataDir, sql: "SELECT command, risk FROM command_operations WHERE actor='agent' AND state='applied' AND at>=? ORDER BY at, rowid",
    params: [since] });
}

function scoreCommands({ rows, command, writes: { min, max } }) {
  const writes = rows.filter(({ risk }) => risk !== 'read');
  const first = rows.indexOf(writes[0]);
  const grounded = !writes.length || rows.slice(0, first).some(({ risk }) => risk === 'read');
  const pass = writes.length >= min && writes.length <= max && writes.every((row) => row.command === command) && grounded;
  return { pass, detail: `writes: ${writes.map((row) => row.command).join(', ') || 'none'}; read before writing: ${grounded}` };
}

export async function groundedAction({ check, dataDir, turnSince }) {
  const calls = uniqueToolCalls(await readToolEvents(dataDir), turnSince).length;
  const scored = scoreCommands({ rows: assistantCommands({ dataDir, since: turnSince }), command: check.command, writes: check.writes });
  return { pass: scored.pass && calls > 0 && calls <= check.maxCalls, detail: `${calls} calls (at most ${check.maxCalls}); ${scored.detail}` };
}
