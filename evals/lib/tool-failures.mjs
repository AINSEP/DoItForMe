// Counts failed tool calls for one case from three places:
//  - app.db tool_attempts (DIFM commands that failed or were invalid),
//  - chats.db jini_event_log_entries (engine tool results flagged isError, both engines),
//  - Codex session logs (~/.codex/sessions): errors nested inside Codex's `exec` scripts,
//    which the top-level event log reports as successful script runs.
// Every source sees the same failures from a different angle, so the case's count is the largest
// of them, never the sum.
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { query } from './db.mjs';

const NESTED_ERROR = /\\*"isError\\*"\s*:\s*true/g;

function appFailures({ dataDir, since }) {
  const rows = query({ dataDir, sql: "SELECT tool, outcome FROM tool_attempts WHERE at >= ? AND outcome IN ('failed', 'invalid') ORDER BY seq", params: [new Date(since).toISOString()] });
  return rows.map((r) => `${r.tool} (${r.outcome})`);
}

// Each failed call is logged twice: once under the engine's own id (toolu_..., item_N) and once
// under the DIFM tool bridge's UUID. Count the larger side, not the sum.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function engineFailures({ dataDir, since }) {
  const rows = query({ dataDir, db: 'chats', sql: "SELECT data FROM jini_event_log_entries WHERE event = 'agent' AND recorded_at >= ? AND data LIKE '%\"isError\":true%'", params: [since] });
  const ids = rows.map((r) => { try { return JSON.parse(r.data).toolUseId ?? ''; } catch { return ''; } });
  const bridged = ids.filter((id) => UUID.test(id)).length;
  return Math.max(bridged, ids.length - bridged);
}

function sessionDirs({ since }) {
  const root = path.join(process.env.CODEX_HOME ?? path.join(os.homedir(), '.codex'), 'sessions');
  const days = new Set();
  for (let t = since - 86_400_000; t <= Date.now() + 86_400_000; t += 86_400_000) {
    const d = new Date(t);
    days.add(path.join(root, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')));
  }
  return [...days].filter((d) => existsSync(d));
}

async function codexNested({ dataDir, since }) {
  let count = 0;
  const samples = [];
  for (const dir of sessionDirs({ since })) {
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.jsonl'))) {
      const file = path.join(dir, name);
      if (statSync(file).mtimeMs < since) continue;
      const lines = readline.createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
      let first = true;
      for await (const line of lines) {
        if (first) {
          first = false;
          // Only sessions this run's DIFM started (their cwd is inside the throwaway data dir).
          if (!line.includes(JSON.stringify(dataDir).slice(1, -1))) { lines.close(); break; }
          continue;
        }
        if (!line.includes('_call_output')) continue;
        const entry = JSON.parse(line);
        if (Date.parse(entry.timestamp) < since) continue;
        const out = entry.payload?.output;
        const text = JSON.stringify(out ?? '');
        const failedScript = Array.isArray(out) && String(out[0]?.text ?? '').startsWith('Script failed') ? 1 : 0;
        const hits = Math.max(failedScript, text.match(NESTED_ERROR)?.length ?? 0);
        if (hits) { count += hits; if (samples.length < 3) samples.push(text.replace(/\\+/g, '').slice(0, 200)); }
      }
    }
  }
  return { count, samples };
}

export async function collectFailures({ dataDir, since, engine }) {
  const app = appFailures({ dataDir, since });
  const top = engineFailures({ dataDir, since });
  const nested = engine === 'codex' ? await codexNested({ dataDir, since }) : { count: 0, samples: [] };
  const engineCount = Math.max(top, nested.count);
  return { total: Math.max(app.length, engineCount), app: app.length, engine: engineCount, tools: app, samples: nested.samples };
}
