import { errorMessage } from './outcome.mjs';

// Report cleanup without copying paths, tool payloads or credentials into eval logs.
export function catalogCleanupFailure(operation, error) {
  const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,30}$/u.test(error.code) ? ` (${error.code})` : '';
  return `  Could not ${operation}${code}.`;
}

export function catalogApprovalFailure(cause) {
  return Object.assign(new Error('The approval control did not respond. Retry the card or check the app for a stuck approval.', { cause }), {
    code: 'EVAL_APPROVAL_CLICK_TIMEOUT',
  });
}

export function catalogFixtureRequirementFailure(requirement, error) {
  return new Error(`Missing fixture requirement "${requirement}": ${errorMessage(error)}`, { cause: error });
}

export function catalogFixtureCheckpointFailure(checkpoint, error) {
  return `${checkpoint}: ${errorMessage(error)}`;
}
