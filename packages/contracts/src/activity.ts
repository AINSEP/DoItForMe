import { z } from 'zod';

export const activityChannel = 'difm:activity:list';
export const activitySources = ['command', 'native', 'browser'] as const;
export const activityRisks = ['read', 'write', 'destructive', 'credential', 'unclassified'] as const;
export const activityApprovals = ['not-required', 'required', 'pending', 'approved', 'declined', 'expired', 'abandoned', 'unknown'] as const;
export const activityOutcomes = ['completed', 'partial-failure', 'failed', 'denied', 'invalid', 'unknown-tool', 'timed-out', 'cancelled', 'unknown'] as const;

export const activityQuery = z.strictObject({
  view: z.enum(['attempts', 'gaps']),
  tool: z.string().trim().max(120).optional(),
  principal: z.string().trim().max(120).optional(),
  source: z.enum(activitySources).optional(),
  risk: z.enum(activityRisks).optional(),
  approval: z.enum(activityApprovals).optional(),
  outcome: z.enum(activityOutcomes).optional(),
  before: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
});

export type ActivityQuery = z.infer<typeof activityQuery>;
export type ActivityRunDisplay = { title?: string; href?: string };
export type ActivityRow = {
  runDisplay?: ActivityRunDisplay;
  operationLabel?: string;
  cursor: number;
  at: string;
  runId: string;
  principal: string;
  agent: string;
  tool: string;
  source: typeof activitySources[number];
  risk: typeof activityRisks[number];
  approval: typeof activityApprovals[number];
  outcome: typeof activityOutcomes[number];
  digest: string;
  durationMs: number | null;
  loginSite?: string | null;
  loginUsername?: string | null;
};
export type ActivityBridge = {
  list: (query: ActivityQuery) => Promise<{ rows: ActivityRow[]; next?: number; unavailable?: { id: string; source: string; reason: string }[] }>;
};
