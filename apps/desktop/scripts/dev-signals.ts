// Kept apart from dev-process.ts because dev-group.ts, which dev-process.ts starts as a child, needs the same list.
export const devStopSignals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
export type DevStopSignal = typeof devStopSignals[number];
