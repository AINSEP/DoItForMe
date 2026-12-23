// Report cleanup without copying paths, tool payloads or credentials into eval logs.
export function catalogCleanupFailure(operation, error) {
  const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,30}$/u.test(error.code) ? ` (${error.code})` : '';
  return `  Could not ${operation}${code}.`;
}

export function catalogFixtureRequirementFailure(requirement, error) {
  return new Error(`Missing fixture requirement "${requirement}": ${error.message}`, { cause: error });
}

export function catalogFixtureCheckpointFailure(checkpoint, error) {
  const reason = error instanceof Error ? error.message : String(error);
  return `${checkpoint}: ${reason}`;
}

export function catalogEngineFailure(engine, timeout, cause) {
  return new Error(`Could not confirm availability of ${engine} within ${timeout / 1000}s.`, { cause });
}

export function catalogModelSelectionFailure(engine) {
  return Object.assign(new Error(`No usable model selection for ${engine}. Choose a concrete model in the app, or set ` +
    "DIFM_EVAL_MODEL to an exact model id from the engine's model list."), { code: 'EVAL_MODEL_UNVERIFIED' });
}
