// Report cleanup without copying paths, tool payloads or credentials into eval logs.
export function catalogCleanupFailure(operation, error) {
  const code = typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,30}$/u.test(error.code) ? ` (${error.code})` : '';
  return `  Could not ${operation}${code}.`;
}
