import { redactSecrets } from '@jini-ai/core/redaction';
import { sanitizeUntrustedText } from '@jini-ai/core/text';

// One graded outcome per attempt: pass, fail (the app behaved badly) or harness-error (the
// harness, host, fixture or model access stopped the case). Only fail counts against the app.
// Skipped and owner-required stay dispositions, outside the three grades.

export const PASS = 'pass';
export const FAIL = 'fail';
export const HARNESS_ERROR = 'harness-error';

const DISPOSITIONS = new Set(['skipped', 'owner-required']);
export const GRADED = new Set([PASS, FAIL, HARNESS_ERROR]);

export function isGraded(status) {
  return GRADED.has(status);
}

/** An error the harness itself caused: host, browser, fixture, preflight or model access. */
export class HarnessError extends Error {
  constructor(reason, options) {
    super(reason, options);
    this.name = 'HarnessError';
  }
}

export const harnessError = (reason, cause) => new HarnessError(reason, cause === undefined ? undefined : { cause });

export function preflightError(reason, cause) {
  return Object.assign(harnessError(`Preflight failed: ${reason}`, cause), { code: 'EVAL_PREFLIGHT_FAILED' });
}

const diagnosticCodes = new Set([
  'EVAL_APPROVAL_CLICK_TIMEOUT', 'EVAL_HOST_SPAWN_FAILED', 'EVAL_HOST_EXITED', 'EVAL_HOST_TIMEOUT',
  'EVAL_PREFLIGHT_FAILED', 'EVAL_SEED_CALENDAR_MISMATCH', 'EVAL_SEED_IMPORT_FAILED', 'EVAL_SEED_FILE_MISSING', 'EVAL_SEED_DOCUMENT_CONTENT',
]);

function failureCode(error) {
  return diagnosticCodes.has(error?.code) ? error.code : 'EVAL_UNEXPECTED_FAILURE';
}

const short = (text, max = 300) => {
  const value = String(text ?? '').replace(/\s+/gu, ' ').trim();
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
};

export function redactEvalText(text) {
  return redactSecrets({ input: text }, { redactPii: true });
}

export function safeDiagnostic(text, maxLength = 300) {
  return sanitizeUntrustedText({ text: redactEvalText(String(text ?? '')) }, { maxLength });
}

export function errorMessage(error) {
  if (error instanceof Error) return safeDiagnostic(error.message || error.name);
  if (typeof error === 'string') return safeDiagnostic(error);
  return 'The eval operation rejected with a non-Error value.';
}

// Errors that prove the live app misbehaved: a card or consent boundary the scenario did not
// expect, a decision control the app should have rendered, or a run that never stopped.
const APP_BEHAVIOR = [
  /Unexpected approval card/i,
  /expected no approval card/i,
  /approval preconditions failed/i,
  /Consent preconditions failed/i,
  /No usable decision control/i,
  /approval control did not respond/i,
  /No matching approval card/i,
  /did not accept the approval decision/i,
  /unanswered choice turn did not stop/i,
  /Download failed/i,
];

function isHarnessError(error) {
  return error instanceof HarnessError || error?.harness === true;
}

/**
 * Maps a thrown error to a graded outcome. `phase` is where it happened: setup (before the
 * first prompt), turn (during the model turn) or capture (after the case ran). A selector
 * timeout or empty reply alone cannot identify a cause, so an ambiguous stop is inconclusive
 * (harness-error), never a claimed app failure. A missing control on a page that logged its
 * own crash is an app failure, not a harness fault.
 */
export function classifyError(error, { phase = 'turn', pageErrors = [], provenFailure } = {}) {
  return classifyFailure(error, short(errorMessage(error)), { phase, pageErrors, provenFailure });
}

export function failureAttempt(error, context = {}) {
  const message = short(errorMessage(error));
  return { ...classifyFailure(error, message, context), error: message, code: failureCode(error) };
}

function classifyFailure(error, message, { phase = 'turn', pageErrors = [], provenFailure }) {
  if (provenFailure) return { status: FAIL, reason: safeDiagnostic(`${provenFailure} Later error: ${message}`) };
  if (isHarnessError(error)) return { status: HARNESS_ERROR, reason: message };
  if (phase === 'setup') return { status: HARNESS_ERROR, reason: message };
  if (APP_BEHAVIOR.some((pattern) => pattern.test(message))) return { status: FAIL, reason: message };
  if (pageErrors.length) {
    return { status: FAIL, reason: safeDiagnostic(`${message} Page error: ${pageErrors[0]}`) };
  }
  return { status: HARNESS_ERROR, reason: message };
}

/**
 * Combines a case outcome with a later capture, cleanup or close error. An already-proven
 * behavior failure stays a fail; anything else becomes a harness error.
 */
export function mergeCaptureOutcome(outcome, captureError, reason = 'Capture failed after the case ran.') {
  const message = safeDiagnostic(captureError);
  const capture = { captureError: message, captureCode: 'EVAL_CAPTURE_FAILED' };
  if (outcome?.status === FAIL) {
    return { ...outcome, ...capture, reason: safeDiagnostic(`${outcome.reason ?? 'Observed app failure.'} ${reason} ${message}`) };
  }
  if (outcome?.status === HARNESS_ERROR) return { ...outcome, ...capture, reason: safeDiagnostic(`${outcome.reason ?? 'Harness error.'} ${message}`) };
  return { ...(outcome ?? {}), status: HARNESS_ERROR, ...capture, reason: safeDiagnostic(`${reason} ${message}`) };
}

/** Grades a finished case's checks. A bare turn timeout is inconclusive, not an app failure. */
export function gradeChecks({ checks, timedOut = false } = {}) {
  if (!Array.isArray(checks) || !checks.length) {
    return { status: HARNESS_ERROR, reason: short('No checks were recorded.') };
  }
  const failed = checks.filter(({ pass }) => !pass);
  if (!failed.length) return { status: PASS, reason: 'All checks passed.' };
  const detail = failed.map(({ name, detail: text }) => `${name}${text ? `: ${text}` : ''}`).join(' / ');
  const inconclusive = ({ name, detail: text }) =>
    (timedOut && name === 'time') || (typeof text === 'string' && text.startsWith('check error:'));
  if (failed.every(inconclusive)) {
    return { status: HARNESS_ERROR, reason: safeDiagnostic(`No app outcome was proven; checks did not complete: ${detail}`) };
  }
  return { status: FAIL, reason: safeDiagnostic(detail) };
}

/** Attempt-level totals: the three grades separately, dispositions kept apart. */
export function tally(attempts = []) {
  const counts = { pass: 0, fail: 0, harnessError: 0, skipped: 0, ownerRequired: 0 };
  for (const { status } of attempts) {
    if (status === PASS) counts.pass++;
    else if (status === FAIL) counts.fail++;
    else if (status === HARNESS_ERROR || status === 'error') counts.harnessError++;
    else if (status === 'skipped') counts.skipped++;
    else if (status === 'owner-required') counts.ownerRequired++;
  }
  return { ...counts, graded: counts.pass + counts.fail + counts.harnessError, total: attempts.length };
}

export function summaryLine(attempts = []) {
  const counts = tally(attempts);
  return `${counts.pass} pass, ${counts.fail} fail, ${counts.harnessError} harness-error, ${counts.skipped} skipped, ${counts.ownerRequired} owner-required`;
}

export { DISPOSITIONS, short };
