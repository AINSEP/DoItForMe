// Report cleanup without copying paths, tool payloads or credentials into eval logs.
export function catalogCleanupFailure(operation, error) {
  const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,30}$/u.test(error.code) ? ` (${error.code})` : '';
  return `  Could not ${operation}${code}.`;
}

export function catalogApprovalFailure(error) {
  const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,30}$/u.test(error.code) ? ` (${error.code})` : '';
  return `The approval control did not respond. Retry the card or check the app for a stuck approval${code}.`;
}

export function catalogFixtureRequirementFailure(requirement, error) {
  return new Error(`Missing fixture requirement "${requirement}": ${error.message}`, { cause: error });
}

export function catalogFixtureCheckpointFailure(checkpoint, error) {
  const reason = error instanceof Error ? error.message : String(error);
  return `${checkpoint}: ${reason}`;
}
