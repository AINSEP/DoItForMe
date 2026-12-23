// How an error that reaches a finished or stopped attempt changes its grade.
import { errorMessage } from './redact.mjs';

const UNEXPECTED_APPROVAL = 'EVAL_UNEXPECTED_APPROVAL';

/** An approval card that really appeared and was not expected: the run itself is the evidence. */
export function unexpectedApproval(message) {
  return Object.assign(new Error(message), { code: UNEXPECTED_APPROVAL });
}

const SETUP_FAILED = 'EVAL_SETUP_FAILED';

/** The run never reached the assistant: a step before its prompt did not happen. */
export function setupFailure(message) {
  return Object.assign(new Error(message), { code: SETUP_FAILED });
}

const statuses = { [UNEXPECTED_APPROVAL]: 'fail', [SETUP_FAILED]: 'setup-failed' };

/** Every other stop proves nothing about the app, a card that never appeared included. */
export const failureStatus = (error) => statuses[error?.code] ?? 'error';

/** A proven failure stays 'fail' and only gains the error; any other attempt becomes 'error'. */
export function attachCaptureError(outcome, error) {
  const message = errorMessage(error);
  outcome.captureError = outcome.captureError ? `${outcome.captureError}; ${message}` : message;
  if (!['fail', 'setup-failed'].includes(outcome.status)) outcome.status = 'error';
  return outcome;
}

export function flagMissingCapture(outcome) {
  if (['error', 'not-runnable', 'setup-failed'].includes(outcome.status)) return;
  if (outcome.captures.some(({ file }) => file.endsWith('.webm')) && outcome.captures.some(({ file }) => file.endsWith('.zip'))) return;
  attachCaptureError(outcome, 'Missing Playwright video or trace.');
}
