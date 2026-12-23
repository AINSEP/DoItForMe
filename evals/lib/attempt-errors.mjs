// How an error that reaches a finished or stopped attempt changes its grade.
import { errorMessage } from './redact.mjs';

const UNEXPECTED_APPROVAL = 'EVAL_UNEXPECTED_APPROVAL';

/** An approval card that really appeared and was not expected: the run itself is the evidence. */
export function unexpectedApproval(message) {
  return Object.assign(new Error(message), { code: UNEXPECTED_APPROVAL });
}

/** Every other stop proves nothing about the app, a card that never appeared included. */
export const failureStatus = (error) => error?.code === UNEXPECTED_APPROVAL ? 'fail' : 'error';

/** A proven failure stays 'fail' and only gains the error; any other attempt becomes 'error'. */
export function attachCaptureError(outcome, error) {
  const message = errorMessage(error);
  outcome.captureError = outcome.captureError ? `${outcome.captureError}; ${message}` : message;
  if (outcome.status !== 'fail') outcome.status = 'error';
  return outcome;
}

export function flagMissingCapture(outcome) {
  if (outcome.status === 'error' || outcome.status === 'not-runnable') return;
  if (outcome.captures.some(({ file }) => file.endsWith('.webm')) && outcome.captures.some(({ file }) => file.endsWith('.zip'))) return;
  attachCaptureError(outcome, 'Missing Playwright video or trace.');
}
