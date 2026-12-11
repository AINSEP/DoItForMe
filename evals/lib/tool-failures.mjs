// Counts failed tool calls for one case from three places:
//  - app.db tool_attempts (DIFM commands that failed or were invalid),
//  - chats.db jini_event_log_entries (engine tool results flagged isError, both engines),
//  - Codex session logs (~/.codex/sessions): errors nested inside Codex's `exec` scripts,
//    which the top-level event log reports as successful script runs.
// Every source sees the same failures from a different angle, so the case's count is the largest
// of them, never the sum.
// Known Jini bug (2026-12-02): on Codex turns `check_messages` and `get_active_context` answer
// HTTP 404 / "not supported". Those are counted separately (`known404`) and never fail a case.
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { query } from './db.mjs';

const NESTED_ERROR = /\\*"isError\\*"\s*:\s*true/g;
const KNOWN_TOOLS = /check_messages|get_active_context/;
const KNOWN_404 = /HTTP 404|status(?: code)?:? 404|\b404 Not Found|not supported/gi;

export function isKnownTool404(tool, result) {
  return KNOWN_TOOLS.test(tool) && new RegExp(KNOWN_404.source, 'i').test(result);
}

function appFailures({ dataDir, since, until }) {
  const rows = query({ dataDir, sql: "SELECT tool, outcome FROM tool_attempts WHERE at >= ? AND (? IS NULL OR at < ?) AND outcome IN ('failed', 'invalid') ORDER BY seq",
    params: [new Date(since).toISOString(), until, until] });
  const all = rows.map((r) => `${r.tool} (${r.outcome})`);
  return { failed: all.filter((t) => !KNOWN_TOOLS.test(t)), known404: all.filter((t) => KNOWN_TOOLS.test(t)).length };
}

// Each failed call is logged twice: once under the engine's own id (toolu_..., item_N) and once
// under the DIFM tool bridge's UUID. Count the larger side, not the sum.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function engineFailures({ dataDir, since, until }) {
  const rows = query({ dataDir, db: 'chats', sql: "SELECT data FROM jini_event_log_entries WHERE event = 'agent' AND recorded_at >= ? AND (? IS NULL OR recorded_at < ?) AND (data LIKE '%\"isError\":true%' OR data LIKE '%\"type\":\"tool_use\"%')", params: [since, until, until] });
  const names = new Map();
  const failed = [];
  for (const r of rows) {
    let e;
    try { e = JSON.parse(r.data); } catch { continue; }
    if (e.type === 'tool_use') names.set(e.id, e.name ?? '');
    else if (e.isError) failed.push(e);
  }
  const known = (e) => isKnownTool404(names.get(e.toolUseId) ?? '', String(e.content ?? ''));
  const side = (list) => { const bridged = list.filter((e) => UUID.test(e.toolUseId ?? '')).length; return Math.max(bridged, list.length - bridged); };
  return { count: side(failed.filter((e) => !known(e))), known404: side(failed.filter(known)) };
}

function sessionDirs({ dataDir, since }) {
  const root = path.join(dataDir, 'codex-state', 'sessions');
  const days = new Set();
  for (let t = since - 86_400_000; t <= Date.now() + 86_400_000; t += 86_400_000) {
    const d = new Date(t);
    days.add(path.join(root, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')));
  }
  return [...days].filter((d) => existsSync(d));
}

export async function* codexEntries({ dataDir, since, until = Infinity }) {
  for (const dir of sessionDirs({ dataDir, since })) {
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.jsonl'))) {
      const file = path.join(dir, name);
      if (statSync(file).mtimeMs < since) continue;
      const lines = readline.createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
      for await (const line of lines) {
        let entry;
        try { entry = JSON.parse(line); } catch { continue; }
        const at = Date.parse(entry.timestamp);
        if (at >= since && at < until) yield { session: name, ...entry };
      }
    }
  }
}

async function codexNested({ dataDir, since, until }) {
  let count = 0;
  let known404 = 0;
  const samples = [];
  const calls = new Map();
  for await (const { payload: p = {}, session } of codexEntries({ dataDir, since, until })) {
    if (!p.call_id) continue;
    const key = session + ':' + p.call_id;
    if (!String(p.type ?? '').endsWith('_call_output')) {
      calls.set(key, `${p.name ?? ''} ${typeof p.arguments === 'string' ? p.arguments : JSON.stringify(p.arguments ?? p.input ?? '')}`);
      continue;
    }
    const out = p.output;
    const text = JSON.stringify(out ?? '');
    const failedScript = Array.isArray(out) && String(out[0]?.text ?? '').startsWith('Script failed') ? 1 : 0;
    const hits = Math.max(failedScript, text.match(NESTED_ERROR)?.length ?? 0);
    if (!hits) continue;
    const knownHere = KNOWN_TOOLS.test(calls.get(key) ?? '') ? hits : Math.min(hits, text.match(KNOWN_404)?.length ?? 0);
    known404 += knownHere;
    count += hits - knownHere;
    if (hits > knownHere && samples.length < 3) samples.push('Nested Codex tool error. See the per-run trace.');
  }
  return { count, known404, samples };
}

export async function collectFailures({ dataDir, since, until = null, realSince = since, realUntil, engine }) {
  const app = appFailures({ dataDir, since, until: until === null ? null : new Date(until).toISOString() });
  const top = engineFailures({ dataDir, since, until });
  const nested = engine === 'codex' ? await codexNested({ dataDir, since: realSince, until: realUntil }) : { count: 0, known404: 0, samples: [] };
  const engineCount = Math.max(top.count, nested.count);
  return {
    total: Math.max(app.failed.length, engineCount), app: app.failed.length, engine: engineCount,
    known404: Math.max(app.known404, top.known404, nested.known404), tools: app.failed, samples: nested.samples,
  };
}
