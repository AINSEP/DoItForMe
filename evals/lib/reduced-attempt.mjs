// The only shapes of an attempt that are written to disk. Replies, transcripts, approval card
// text, browser field values and raw failure detail are left out.
import { writeFile } from 'node:fs/promises';
import { redactData, redactText, safeDiagnostic } from './redact.mjs';

const KEPT = ['id', 'page', 'engine', 'command', 'attempt', 'status', 'seconds', 'efficiency', 'invokeMetrics', 'navigation',
  'knownRed', 'turnTimes', 'model', 'failedTools', 'known404', 'browserMode', 'batch', 'batchPosition', 'session', 'label', 'aiStatus'];
const TEXT = ['error', 'captureError', 'supplementError', 'traceError', 'compatibilityNote', 'skip'];
// Flags whose values are paths on the machine that ran the evals.
const PATH_FLAGS = new Set(['--data-root', '--ainsep-repo']);

const note = (value, max = 600) => value === undefined ? undefined : safeDiagnostic(value, max);
const asText = (value) => typeof value === 'string' ? value : JSON.stringify(value);
// Harness files are named by their place inside the run folder, never by where that folder is.
const tail = (value, count) => value?.split(/[\\/]/u).filter(Boolean).slice(-count).join('/');
export const folderName = (value) => tail(value, 1);

const approvalSummary = ({ kind, via, matched }) => ({ kind, via, matched });
const reducedCheck = ({ name, pass, detail, publicDetail, infrastructure }) =>
  ({ name, pass, detail: note(asText(publicDetail ?? detail), 240), infrastructure });

function reducedFixture({ id, instructions, status, detail }) {
  const shown = id === 'owner:approval-card' && detail ? approvalSummary(detail) : detail;
  return { id, instructions, status, detail: note(asText(shown), 240) };
}

export function browserRecordSummaries(records) {
  return redactData(records.map(({ kind, route, result, fields, query }) => ({ kind, route, result,
    fieldCount: Object.keys(fields ?? {}).length, queryCount: Object.keys(query ?? {}).length })));
}

function reducedEvidence({ checks = [], approvals = [], fixtureEvidence, gaps, fixtureErrors, browserRecords }) {
  return {
    checks: checks.map(reducedCheck),
    approvals: approvals.map(approvalSummary),
    fixtureEvidence: fixtureEvidence?.map(reducedFixture),
    gaps: gaps?.map(({ code, category, evidence, fix }) => ({ code, category, evidence: note(evidence, 400), fix })),
    fixtureErrors: fixtureErrors?.map((error) => note(asText(error))),
    browserRecords: browserRecords && browserRecordSummaries(browserRecords),
  };
}

function reducedRun({ compatibility, reset, trace, shots, captures }) {
  return {
    compatibility: compatibility && { ...compatibility, reason: note(compatibility.reason) },
    reset: reset && { ...reset, leftovers: reset.leftovers?.map((leftover) => note(asText(leftover))) },
    trace: tail(trace, 3),
    shots: shots?.map((shot) => tail(shot, 2)),
    captures: captures?.map(({ file, bytes }) => ({ file: tail(file, 2), bytes })),
  };
}

export function reportAttempt(attempt) {
  const kept = Object.fromEntries(KEPT.map((key) => [key, attempt[key]]));
  const text = Object.fromEntries(TEXT.map((key) => [key, note(attempt[key])]));
  return redactData({ ...kept, ...text, ...reducedEvidence(attempt), ...reducedRun(attempt) });
}

/** Keeps the flag names, which the tier and summary readers use, and drops path values. */
export function optionsText(options) {
  const kept = [];
  let dropping = false;
  for (const token of Array.isArray(options) ? options : options.split(' ')) {
    if (token.startsWith('--')) {
      const [flag] = token.split('=', 1);
      dropping = PATH_FLAGS.has(flag);
      kept.push(dropping ? flag : token);
    } else if (!dropping) kept.push(token);
  }
  return redactText(kept.join(' '));
}

const save = (file, data, options) => writeFile(file, JSON.stringify(data, null, 2), options);
export const saveAttempts = (file, attempts) => save(file, attempts.map(reportAttempt));
export const saveResult = (file, outcome) => save(file, reportAttempt(outcome));
export const saveBrowserRecords = (file, records) => save(file, browserRecordSummaries(records), { mode: 0o600 });
