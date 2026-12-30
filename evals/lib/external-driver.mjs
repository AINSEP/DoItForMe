export const externalDriver = process.env.JINI_EXTERNAL_DRIVER === '1';

export async function requireExternalDriver() {
  const { AGENT_DEFS } = await import('@jini-ai/agent-runtime');
  if (!AGENT_DEFS?.some(({ id }) => id === 'external-driver')) {
    throw new Error('external-driver runtime not installed; needs the next @jini-ai release');
  }
}

export function externalCaseBlocker(c) {
  if (c.turns.some(({ engine }) => engine)) return 'Case requires switching to another model runtime.';
  const checks = [...c.checks, ...(c.baseline ?? []), ...c.turns.flatMap(({ checks = [], beforeApprovalChecks = [] }) =>
    [...checks, ...beforeApprovalChecks])];
  if (checks.some(({ type }) => type === 'judge')) return 'Case requires a separate CLI judge.';
}
