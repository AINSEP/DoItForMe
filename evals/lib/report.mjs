import { redactValue } from '@jini-ai/core/redaction';
// Aggregates attempts into pass / fail / flaky per (case, engine), writes development/evals/<date>.md
// plus a JSON twin, and diffs against the previous run so regressions show.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { summaryLines } from './invoke-metrics.mjs';
import { gapLines } from './trace.mjs';
import { efficiencyLabel } from './efficiency.mjs';
import { FAIL, HARNESS_ERROR, PASS, safeDiagnostic, tally } from './outcome.mjs';

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

export function hasFailingOutcome({ attempts, rows = [], failIndividualAttempts }) {
  return rows.some(({ status }) => status === FAIL || status === HARNESS_ERROR) ||
    Boolean(failIndividualAttempts && attempts.some(({ status }) => status === FAIL || status === HARNESS_ERROR || status === 'error'));
}

export function aggregate(attempts) {
  const groups = new Map();
  for (const a of attempts) {
    const key = `${a.id}|${a.engine}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  return [...groups.values()].map((list) => {
    const ran = list.filter((a) => a.status !== 'skipped');
    const passed = ran.filter((a) => a.status === PASS).length;
    const ownerRequired = ran.filter((a) => a.status === 'owner-required').length;
    const failures = ran.filter((a) => a.status === FAIL).length;
    const harnessErrors = ran.filter((a) => a.status === HARNESS_ERROR || a.status === 'error').length;
    const status = groupStatus({ runs: ran.length, passed, ownerRequired, failures });
    const note = groupNote(list, ran, ownerRequired);
    return {
      id: list[0].id, page: list[0].page, engine: list[0].engine, status, passed, ownerRequired, harnessErrors, runs: ran.length, behaviorRuns: passed + failures,
      seconds: median(ran.map((a) => a.seconds)), failedTools: Math.max(0, ...ran.map((a) => a.failedTools ?? 0)),
      efficiency: ran.length ? ran.map((a) => efficiencyLabel(a.efficiency)).join(' / ') : '—',
      known404: Math.max(0, ...ran.map((a) => a.known404 ?? 0)),
      approvals: Math.max(0, ...ran.map((a) => a.approvals?.length ?? 0)), note,
    };
  });
}

// App failures dominate a group; a group of only harness errors says nothing about the app.
function groupStatus({ runs, passed, ownerRequired, failures }) {
  if (!runs) return 'skipped';
  if (passed === runs) return PASS;
  if (passed + ownerRequired === runs) return 'owner-required';
  if (!failures) return HARNESS_ERROR;
  return passed ? 'flaky' : FAIL;
}

function groupNote(list, ran, ownerRequired) {
  if (!ran.length) return list[0].skip;
  const bad = ran.find(({ status }) => status === FAIL) ??
    ran.find(({ status }) => status !== PASS && status !== 'owner-required');
  if (!bad) return ownerRequired ? 'Native evidence still required.' : '';
  return bad.reason ?? bad.error ?? failedChecksNote(bad.checks);
}

function failedChecksNote(checks = []) {
  return checks.filter(({ pass }) => !pass).map(({ name, detail }) => `${name}: ${detail}`).join(' / ');
}

/** Pass rate over attempts that actually exercised app behavior: harness errors and owner-required are excluded. */
export function passRate(row) {
  return row.behaviorRuns ? `${row.passed}/${row.behaviorRuns}` : '—';
}

function efficiencyLines(attempts) {
  return attempts.filter(({ efficiency }) => efficiency).flatMap(({ id, engine, attempt, efficiency }) => [
    `### ${id} · ${engine} · Attempt ${attempt}`, '',
    efficiencyLabel(efficiency), '',
    ...(!efficiency.unavailable ? [`- Case ops: ${formatOps(efficiency.ops)}`,
      ...efficiency.turns.map((turn) => `- Turn ${turn.number} (step ${turn.step}): ${efficiencyLabel(turn)}. Ops: ${formatOps(turn.ops)}`), ''] : []),
  ]);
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
    try { return { file: f, ...JSON.parse(readFileSync(path.join(dir, f), 'utf8')) }; } catch { return null; }
  }).filter((r) => r?.startedAt && r.startedAt < startedAt && tierOf(r) === tier).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return runs.at(-1) ?? null;
}

const rank = { pass: 4, 'owner-required': 3, flaky: 2, fail: 1, skipped: 0 };

function isRegression(before, after) {
  return after !== 'skipped' && rank[after] < rank[before];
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
    const worse = isRegression(p.status, r.status);
    if (worse) regressions++;
    lines.push(`- ${worse ? 'REGRESSION' : 'CHANGED'} ${r.id} (${r.engine}): ${p.status} -> ${r.status}`);
  }
  for (const [k, p] of before) if (!rows.some((r) => `${r.id}|${r.engine}` === k)) lines.push(`- not run this time: ${p.id} (${p.engine}), was ${p.status}`);
  return { lines: lines.length ? lines : ['No status changes.'], regressions };
}

function summarizeCheck({ name, pass, detail }) {
  return { name, pass, detail: safeDiagnostic(detail, 240) };
}

function summarizeFixture({ id, status, instructions, detail }) {
  return { id, status, instructions, detail: typeof detail === 'string' ? safeDiagnostic(detail, 240) : undefined };
}

export function reportAttempt(attempt) {
  const { id, page, engine, command, attempt: number, status, code, reason, error, captureError, captureCode, supplementError,
    skip, seconds, efficiency, invokeMetrics, navigation, failedTools, known404, approvals = [], checks = [],
    fixtureEvidence = [], turnTimes, trace, gaps, knownRed, shots, browserMode, pageErrorCount, pageErrorOverflow,
    label, aiStatus, fixtureErrors, captures } = attempt;
  return redactValue({ value: {
    id, page, engine, command, attempt: number, status, code, reason, error, captureError, captureCode, supplementError,
    skip, seconds, efficiency, invokeMetrics, navigation, failedTools, known404, turnTimes, trace, gaps, knownRed,
    shots, browserMode, pageErrorCount, pageErrorOverflow, label, aiStatus, captures,
    fixtureErrors: fixtureErrors?.map((error) => safeDiagnostic(error)),
    approvals: approvals.map(({ kind, via, matched }) => ({ kind, via, matched })),
    checks: checks.map(summarizeCheck),
    fixtureEvidence: fixtureEvidence.map(summarizeFixture),
  } }, { redactPii: true });
}

export function browserRecordSummaries(records) {
  return records.map(({ kind, route, result, fields, query }) => ({
    kind,
    route: safeDiagnostic(route, 120),
    result: safeDiagnostic(result, 120),
    fieldCount: Object.keys(fields ?? {}).length,
    queryCount: Object.keys(query ?? {}).length,
  }));
}

export async function writeReport({ repo, startedAt, options, tier, attempts: rawAttempts, runDir, globalError }) {
  const attempts = rawAttempts.map(reportAttempt);
  const diagnostic = globalError && safeDiagnostic(globalError);
  const dir = path.join(repo, 'development', 'evals');
  await mkdir(dir, { recursive: true });
  const rows = aggregate(attempts);
  const counts = tally(attempts);
  const prev = previousRun({ dir, startedAt, tier });
  const d = diff({ prev, rows });
  const t = new Date(startedAt);
  const date = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const stem = tier === 'core' ? date : `${date}-${tier}`;
  let base = stem;
  for (let i = 2; existsSync(path.join(dir, `${base}.md`)); i++) base = `${stem}-${i}`;
  const native = attempts.flatMap((a) => a.fixtureEvidence ?? []).filter(({ status }) => status === 'owner-required').length;
  const md = [
    `# AI evals ${date} (${tier} tier)`,
    '',
    `Run started ${startedAt}. Options: \`${safeDiagnostic(options)}\`. Artifacts: \`${safeDiagnostic(runDir)}\`.`,
    '',
    `**${rows.length} case/engine pairs from ${counts.total} attempts: ${counts.pass} pass, ${counts.fail} fail, ${counts.harnessError} harness-error, ${counts.skipped} skipped, ${counts.ownerRequired} owner-required.**`,
    '',
    ...(diagnostic ? ['## Run aborted', '', diagnostic, ''] : []),
    '| Case | Page | Engine | Result | Pass rate | Time (s, median) | Failed tools | Efficiency | Known 404 | Approvals | Notes |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.id} | ${esc(r.page)} | ${r.engine} | ${r.status.toUpperCase()} | ${passRate(r)} | ${r.seconds} | ${r.failedTools} | ${esc(r.efficiency)} | ${r.known404} | ${r.approvals} | ${esc(r.note).slice(0, 400)} |`),
    '',
    ...(attempts.some((a) => a.command || a.navigation) || options.split(' ').includes('--summary')
      ? ['## Summary', '', ...summaryLines(attempts), ''] : []),
    ...(native ? [`Native checkpoints requiring owner evidence across attempts: ${native}.`, ''] : []),
    'Known 404 = Codex calls to `check_messages` / `get_active_context` that hit the known Jini HTTP 404; they never fail a case.',
    '',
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
    ...attempts.filter(({ status }) => status !== 'skipped').flatMap(({ id, engine, attempt, trace, gaps }) => [
      `### ${id} · ${engine} · Attempt ${attempt}`, '',
      ...(trace ? [`Trace: \`${trace}\``, ''] : []),
      ...gapLines(gaps ?? []), '',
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
    ...(rows.some((r) => r.status === 'flaky') ? rows.filter((r) => r.status === 'flaky').map((r) => `- ${r.id} (${r.engine}): ${passRate(r)}. ${esc(r.note).slice(0, 300)}`) : ['None.']),
    '',
  ].join('\n');
  await writeFile(path.join(dir, `${base}.md`), md);
  await writeFile(path.join(dir, `${base}.json`), `${JSON.stringify({ startedAt, options: safeDiagnostic(options), tier, tally: counts, globalError: diagnostic, rows, attempts }, null, 2)}\n`);
  return { file: path.join(dir, `${base}.md`), rows, regressions: d.regressions };
}
