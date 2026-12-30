// Aggregates attempts into pass / fail / flaky per (case, engine), writes development/evals/<date>.md
// plus a JSON twin, and diffs against the previous run so regressions show.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isBehavior, passRate, summarize } from './outcome.mjs';
import { summaryLines } from './invoke-metrics.mjs';
import { gapLines } from './trace.mjs';
import { efficiencyLabel } from './efficiency.mjs';
import { folderName, optionsText, reportAttempt } from './reduced-attempt.mjs';

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

export function hasFailingOutcome({ attempts, rows = [], failIndividualAttempts }) {
  return rows.some(({ status }) => status === 'fail') ||
    attempts.some(({ status }) => ['error', 'unverified', 'not-runnable', 'setup-failed'].includes(status) || (failIndividualAttempts && status === 'fail'));
}

export function aggregate(attempts) {
  const groups = new Map();
  for (const a of attempts) {
    const key = `${a.id}|${a.engine}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  return [...groups.values()].map((list) => {
    const ran = list.filter(isBehavior);
    return {
      ...summarize(list),
      seconds: median(ran.map((a) => a.seconds)), failedTools: Math.max(0, ...ran.map((a) => a.failedTools ?? 0)),
      efficiency: ran.length ? ran.map((a) => efficiencyLabel(a.efficiency)).join(' / ') : '—',
      known404: Math.max(0, ...ran.map((a) => a.known404 ?? 0)),
      approvals: Math.max(0, ...ran.map((a) => a.approvals?.length ?? 0)),
    };
  });
}

function efficiencyLines(attempts) {
  return attempts.filter(({ efficiency }) => efficiency).flatMap(({ id, engine, attempt, efficiency }) => [
    `### ${id} · ${engine} · Attempt ${attempt}`, '',
    efficiencyLabel(efficiency), '',
    ...(!efficiency.unavailable ? [`- Case ops: ${formatOps(efficiency.ops)}`,
      ...efficiency.turns.map((turn) => `- Turn ${turn.number} (step ${turn.step}): ${efficiencyLabel(turn)}. Ops: ${formatOps(turn.ops)}`), ''] : []),
  ]);
}

function batchLines(attempts) {
  return [
    '## Batch sessions', '',
    '| Case | Engine | Attempt | Result | Batch | Position | Session | Reset | Leftovers |',
    '|---|---|---|---|---|---|---|---|---|',
    ...attempts.map(({ id, engine, attempt, status, batch, batchPosition, session, reset }) =>
      `| ${esc(id)} | ${esc(engine)} | ${attempt} | ${status} | ${batch ?? '—'} | ${batchPosition ?? '—'} | ${session ?? '—'} | ${reset?.status ?? '—'} | ${esc(reset?.leftovers?.join(', '))} |`),
    '',
  ];
}

function formatOps(ops) {
  return Object.entries(ops).map(([name, { applied, failed }]) => `${name} ${applied} applied, ${failed} failed`).join('; ') || 'none';
}

/** Older JSON files have no tier; infer it from their options. */
const tierOf = (run) => run.tier ?? (/--case/.test(run.options ?? '') ? 'case' : /--stress/.test(run.options ?? '') ? 'stress' : /--quick/.test(run.options ?? '') ? 'quick' : 'core');

/** The latest earlier run of the same tier (quick runs compare with quick runs, stress with stress). */
function previousRun({ dir, startedAt, tier }) {
  if (!existsSync(dir)) return null;
  const runs = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    try { return { file: f, ...JSON.parse(readFileSync(path.join(dir, f), 'utf8')) }; }
    catch (error) {
      if (error instanceof SyntaxError || error.code === 'ENOENT') return null;
      throw error;
    }
  }).filter((r) => r?.startedAt && r.startedAt < startedAt && tierOf(r) === tier).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return runs.at(-1) ?? null;
}

const RANK = { pass: 4, flaky: 3, 'owner-required': 2, fail: 1 };
const NO_EVIDENCE = ['unverified', 'error', 'not-runnable', 'setup-failed'];

function changeLabel(before, row) {
  if (['pass', 'flaky'].includes(before.status) && NO_EVIDENCE.includes(row.status)) {
    return 'REGRESSION (evidence lost, not a behaviour failure)';
  }
  return RANK[row.status] < RANK[before.status] && row.runs > 0 ? 'REGRESSION' : 'CHANGED';
}

function diff({ prev, rows }) {
  if (!prev) return { lines: ['No previous run to compare with.'], regressions: 0 };
  const before = new Map(prev.rows.map((r) => [`${r.id}|${r.engine}`, r]));
  const lines = [];
  let regressions = 0;
  for (const r of rows) {
    const p = before.get(`${r.id}|${r.engine}`);
    if (!p) { lines.push(`- NEW ${r.id} (${r.engine}): ${r.status}`); continue; }
    if (p.status === r.status) continue;
    const label = changeLabel(p, r);
    if (label !== 'CHANGED') regressions++;
    lines.push(`- ${label} ${r.id} (${r.engine}): ${p.status} -> ${r.status}`);
  }
  for (const [k, p] of before) if (!rows.some((r) => `${r.id}|${r.engine}` === k)) lines.push(`- not run this time: ${p.id} (${p.engine}), was ${p.status}`);
  return { lines: lines.length ? lines : ['No status changes.'], regressions };
}

export async function writeReport({ repo, startedAt, options: rawOptions, tier, attempts: rawAttempts, runDir: rawRunDir }) {
  const attempts = rawAttempts.map(reportAttempt);
  const options = optionsText(rawOptions);
  const runDir = folderName(rawRunDir);
  const dir = path.join(repo, 'development', 'evals');
  await mkdir(dir, { recursive: true });
  const rows = aggregate(attempts);
  const prev = previousRun({ dir, startedAt, tier });
  const d = diff({ prev, rows });
  const t = new Date(startedAt);
  const date = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const stem = tier === 'core' ? date : `${date}-${tier}`;
  let base = stem;
  for (let i = 2; existsSync(path.join(dir, `${base}.md`)); i++) base = `${stem}-${i}`;
  const count = (s) => rows.filter((r) => r.status === s).length;
  const native = attempts.flatMap((a) => a.fixtureEvidence ?? []).filter(({ status }) => status === 'owner-required').length;
  const md = reportText({ date, tier, startedAt, options, runDir, rows, attempts, count, native, prev, d });
  await writeFile(path.join(dir, `${base}.md`), md);
  await writeFile(path.join(dir, `${base}.json`), `${JSON.stringify({ startedAt, options, tier, rows, attempts }, null, 2)}\n`);
  return { file: path.join(dir, `${base}.md`), rows, regressions: d.regressions };
}

function reportText({ date, tier, startedAt, options, runDir, rows, attempts, count, native, prev, d }) {
  return [
    `# AI evals ${date} (${tier} tier)`,
    '',
    `Run started ${startedAt}. Options: \`${options}\`. Run folder (screenshots, logs, data dir): \`${runDir}\`.`,
    '',
    `**${rows.length} case/engine pairs: ${count('pass')} pass, ${count('fail')} fail, ${count('flaky')} flaky, ${count('error')} error, ${count('unverified')} unverified, ${count('not-runnable')} not runnable, ${count('setup-failed')} setup failed, ${count('skipped')} skipped, ${count('owner-required')} owner-required.**`,
    '',
    '| Case | Page | Engine | Result | Pass rate | Errors | Unverified | Time (s, median) | Failed tools | Efficiency | Known 404 | Approvals | Notes |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.id} | ${esc(r.page)} | ${r.engine} | ${r.status.toUpperCase()} | ${passRate(r)} | ${r.errors} | ${r.unverified} | ${r.seconds} | ${r.failedTools} | ${esc(r.efficiency)} | ${r.known404} | ${r.approvals} | ${esc(r.note).slice(0, 400)} |`),
    '',
    ...(attempts.some((a) => a.command || a.navigation) || options.split(' ').includes('--summary')
      ? ['## Summary', '', ...summaryLines(attempts), ''] : []),
    ...(native ? [`Native checkpoints requiring owner evidence across attempts: ${native}.`, ''] : []),
    'Known 404 = Codex calls to `check_messages` / `get_active_context` that hit the known Jini HTTP 404; they never fail a case.',
    '',
    ...batchLines(attempts),
    '## Efficiency',
    '',
    'Advisory only. Work calls (app commands) and lookup calls (discovery and tool loading) have separate budgets. Other calls are reported without a call budget. Efficiency never changes the outcome grade.',
    '',
    ...efficiencyLines(attempts),
    `## Diff against the previous ${tier} run${prev ? ` (${prev.file})` : ''}`,
    '',
    ...d.lines,
    '',
    '## Gap analysis',
    '',
    ...attempts.filter(({ status }) => status !== 'skipped').flatMap(({ id, engine, attempt, trace, traceError, gaps }) => [
      `### ${id} · ${engine} · Attempt ${attempt}`, '',
      ...(trace ? [`Trace: \`${trace}\``, ''] : []),
      ...(traceError ? [esc(traceError)] : gapLines(gaps ?? [])), '',
    ]),
    ...attempts.filter((attempt) => attempt.fixtureEvidence?.length).flatMap(({ id, engine, attempt, fixtureEvidence, knownRed }) => [
      `### Fixture and owner evidence · ${id} · ${engine} · Attempt ${attempt}`, '',
      ...(knownRed ? [`Known red (still graded): ${esc(knownRed.issue)} — ${esc(knownRed.reason)}`, ''] : []),
      ...fixtureEvidence.map(({ id: name, instructions, status, detail }) =>
        `- **${esc(status)}** ${esc(name)}${instructions ? ` — ${esc(instructions)}` : ''}. ${esc(detail)}`),
      '',
    ]),
    '## Flaky',
    '',
    ...(rows.some((r) => r.status === 'flaky') ? rows.filter((r) => r.status === 'flaky').map((r) => `- ${r.id} (${r.engine}): ${r.passed}/${r.runs}. ${esc(r.note).slice(0, 300)}`) : ['None.']),
    '',
  ].join('\n');
}
