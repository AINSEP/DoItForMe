// Aggregates attempts into pass / fail / flaky per (case, engine), writes development/evals/<date>.md
// plus a JSON twin, and diffs against the previous run so regressions show.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

export function aggregate(attempts) {
  const groups = new Map();
  for (const a of attempts) {
    const key = `${a.id}|${a.engine}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  return [...groups.values()].map((list) => {
    const ran = list.filter((a) => a.status !== 'skipped');
    const passed = ran.filter((a) => a.status === 'pass').length;
    const status = !ran.length ? 'skipped' : passed === ran.length ? 'pass' : passed === 0 ? 'fail' : 'flaky';
    const firstBad = ran.find((a) => a.status !== 'pass');
    const note = !ran.length ? list[0].skip
      : firstBad ? (firstBad.error ?? firstBad.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`).join(' / '))
      : '';
    return {
      id: list[0].id, page: list[0].page, engine: list[0].engine, status, passed, runs: ran.length,
      seconds: median(ran.map((a) => a.seconds)), failedTools: Math.max(0, ...ran.map((a) => a.failedTools ?? 0)),
      approvals: Math.max(0, ...ran.map((a) => a.approvals?.length ?? 0)), note,
    };
  });
}

function previousRun({ dir, startedAt }) {
  if (!existsSync(dir)) return null;
  const runs = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    try { return { file: f, ...JSON.parse(readFileSync(path.join(dir, f), 'utf8')) }; } catch { return null; }
  }).filter((r) => r?.startedAt && r.startedAt < startedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return runs.at(-1) ?? null;
}

function diff({ prev, rows }) {
  if (!prev) return { lines: ['No previous run to compare with.'], regressions: 0 };
  const before = new Map(prev.rows.map((r) => [`${r.id}|${r.engine}`, r]));
  const lines = [];
  let regressions = 0;
  const rank = { pass: 3, flaky: 2, fail: 1, error: 1, skipped: 0 };
  for (const r of rows) {
    const p = before.get(`${r.id}|${r.engine}`);
    if (!p) { lines.push(`- NEW ${r.id} (${r.engine}): ${r.status}`); continue; }
    if (p.status === r.status) continue;
    const worse = rank[r.status] < rank[p.status] && r.status !== 'skipped';
    if (worse) regressions++;
    lines.push(`- ${worse ? 'REGRESSION' : 'CHANGED'} ${r.id} (${r.engine}): ${p.status} -> ${r.status}`);
  }
  for (const [k, p] of before) if (!rows.some((r) => `${r.id}|${r.engine}` === k)) lines.push(`- not run this time: ${p.id} (${p.engine}), was ${p.status}`);
  return { lines: lines.length ? lines : ['No status changes.'], regressions };
}

export async function writeReport({ repo, startedAt, options, attempts, runDir }) {
  const dir = path.join(repo, 'development', 'evals');
  await mkdir(dir, { recursive: true });
  const rows = aggregate(attempts);
  const prev = previousRun({ dir, startedAt });
  const d = diff({ prev, rows });
  const t = new Date(startedAt);
  const date = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  let base = date;
  for (let i = 2; existsSync(path.join(dir, `${base}.md`)); i++) base = `${date}-${i}`;
  const count = (s) => rows.filter((r) => r.status === s).length;
  const md = [
    `# AI evals ${date}`,
    '',
    `Run started ${startedAt}. Options: \`${options}\`. Artifacts (screenshots, logs, data dir): \`${runDir}\`.`,
    '',
    `**${rows.length} case/engine pairs: ${count('pass')} pass, ${count('fail')} fail, ${count('flaky')} flaky, ${count('skipped')} skipped.**`,
    '',
    '| Case | Page | Engine | Result | Pass rate | Time (s, median) | Failed tools | Approvals | Notes |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.id} | ${esc(r.page)} | ${r.engine} | ${r.status.toUpperCase()} | ${r.passed}/${r.runs} | ${r.seconds} | ${r.failedTools} | ${r.approvals} | ${esc(r.note).slice(0, 400)} |`),
    '',
    `## Diff against previous run${prev ? ` (${prev.file})` : ''}`,
    '',
    ...d.lines,
    '',
    '## Flaky',
    '',
    ...(rows.some((r) => r.status === 'flaky') ? rows.filter((r) => r.status === 'flaky').map((r) => `- ${r.id} (${r.engine}): ${r.passed}/${r.runs}. ${esc(r.note).slice(0, 300)}`) : ['None.']),
    '',
  ].join('\n');
  await writeFile(path.join(dir, `${base}.md`), md);
  await writeFile(path.join(dir, `${base}.json`), `${JSON.stringify({ startedAt, options, rows, attempts: attempts.map(({ transcript, ...a }) => a) }, null, 2)}\n`);
  return { file: path.join(dir, `${base}.md`), rows, regressions: d.regressions };
}
