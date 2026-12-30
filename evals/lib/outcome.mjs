import { catalogCleanupFailure } from './failure.mjs';

export const isBehavior = ({ status }) => status === 'pass' || status === 'fail';

function infrastructure(check) {
  return typeof check?.pass !== 'boolean' || check.detail?.startsWith?.('check error:') || check.infrastructure === true;
}

// 'requested-only' proves the launch and engine but has no runtime model receipt.
export const isGradable = (compatibility) => !compatibility || ['verified', 'requested-only'].includes(compatibility.status);

// A real behaviour failure outranks missing model evidence.
function verdictFor({ checks, compatibility, fixtureEvidence }) {
  if (checks.some((check) => !infrastructure(check) && !check.pass)) return { status: 'fail' };
  if (!isGradable(compatibility)) return { status: 'unverified', error: compatibility.reason };
  if (checks.some(infrastructure)) return { status: 'error', error: 'A check could not complete.' };
  return { status: fixtureEvidence?.some((item) => item.status === 'owner-required') ? 'owner-required' : 'pass' };
}

export function gradeChecks({ checks, timedOut, compatibility, fixtureEvidence }) {
  if (timedOut) return { status: 'error', error: 'Turn timed out before grading.' };
  if (!Array.isArray(checks) || !checks.some((check) => !infrastructure(check) && !['time', 'failed-tools', 'invalid calls'].includes(check.name))) {
    return { status: 'error', error: 'No completed behavior checks.' };
  }
  const verdict = verdictFor({ checks, compatibility, fixtureEvidence });
  const noted = compatibility && compatibility.status !== 'verified' && verdict.status !== 'unverified';
  return noted ? { ...verdict, compatibilityNote: compatibility.reason } : verdict;
}

export async function traceResult(write, home) {
  try {
    const trace = await write();
    return { trace: home(trace.file), gaps: trace.gaps };
  } catch (error) {
    return { traceError: catalogCleanupFailure('write the case trace', error) };
  }
}

export function groupStatus(list) {
  const grades = new Set(list.filter(isBehavior).map(({ status }) => status));
  if (grades.size === 2) return 'flaky';
  if (grades.has('fail')) return 'fail';
  if (list.some(({ status }) => status === 'owner-required')) return 'owner-required';
  if (grades.has('pass')) return 'pass';
  return ['setup-failed', 'error', 'unverified', 'not-runnable'].find((state) => list.some(({ status }) => status === state)) ?? 'skipped';
}

function issue(attempt) {
  // A proven failure keeps its own evidence beside any later capture or close error.
  if (attempt.status === 'fail' && attempt.captureError) return [attempt.error ?? failedChecks(attempt), attempt.captureError].filter(Boolean).join('; ');
  if (attempt.error) return attempt.error;
  if (attempt.captureError) return attempt.captureError;
  if (attempt.status === 'owner-required') return 'Native evidence still required.';
  return failedChecks(attempt);
}

function failedChecks({ checks }) {
  return checks?.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`).join(' / ');
}

export function summarize(list) {
  const ran = list.filter(isBehavior);
  const status = groupStatus(list);
  const count = (state) => list.filter((a) => a.status === state).length;
  const notes = list.flatMap((a) => [a.compatibilityNote && `Model evidence: ${a.compatibilityNote}`, issue(a), a.traceError])
    .filter(Boolean);
  return {
    id: list[0].id, page: list[0].page, engine: list[0].engine, status, passed: count('pass'), runs: ran.length,
    ownerRequired: count('owner-required'), errors: count('error'), unverified: count('unverified'),
    note: status === 'skipped' ? list[0].skip : [...new Set(notes)].join(' / '),
  };
}

export const passRate = ({ passed, runs }) => runs ? `${passed}/${runs}` : '—';
