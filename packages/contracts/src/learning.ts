import { z } from 'zod';

export const learningStatuses = ['applied', 'pending', 'rejected', 'undone'] as const;
export const learningKinds = ['memory', 'skill', 'curator'] as const;
export const learningActions = ['added', 'edited', 'archived', 'restored', 'blocked'] as const;
export const learningTriggers = ['thumbs-up', 'correction', 'remember', 'periodic', 'curator', 'manual', 'ai'] as const;

export type LearningStatus = typeof learningStatuses[number];
export type LearningKind = typeof learningKinds[number];
export type LearningAction = typeof learningActions[number];
export type LearningTrigger = typeof learningTriggers[number];

export type LearningEvent = {
  id: string;
  groupId: string;
  kind: LearningKind;
  action: LearningAction;
  /** The memory id or skill id the row is about. Empty for a blocked row. */
  targetKey: string;
  beforeText: string | null;
  afterText: string | null;
  risk: 'safe' | 'risky';
  riskReasons: string[];
  status: LearningStatus;
  trigger: LearningTrigger;
  sourceRunId: string | null;
  sourceConversationId: string | null;
  sourceMessageId: string | null;
  createdAt: number;
  decidedAt: number | null;
  undoOf: string | null;
  /** Computed from the current memory when reading the learning feed or an entry. */
  canUndo?: boolean;
  undoReason?: string;
};

export type LearningFeedPage = { events: LearningEvent[]; nextOffset: number | null; pendingCount: number };

export const learningFeedInput = z.strictObject({
  status: z.enum(learningStatuses).optional(),
  kind: z.enum(learningKinds).optional(),
  query: z.string().max(240).optional(),
  messageId: z.string().min(1).max(120).optional(),
  runId: z.string().min(1).max(120).optional(),
  /** The memory or skill the entries are about. */
  targetKey: z.string().min(1).max(120).optional(),
  offset: z.number().int().min(0).optional(),
});
export const learningEventId = z.strictObject({ id: z.string().min(1).max(120) });
export const learningEditInput = z.strictObject({ id: z.string().min(1).max(120), text: z.string().min(1).max(500) });
export const learningDecideInput = z.strictObject({ id: z.string().min(1).max(120), accept: z.boolean() });

export const learningSettingsValue = z.strictObject({
  autoApply: z.boolean(),
  paused: z.boolean(),
  dailyCap: z.number().int().min(1).max(100),
  reviewModel: z.string().min(1).max(120).nullable(),
  reviewReasoning: z.string().min(1).max(40).nullable(),
});
export const learningSettingsUpdate = learningSettingsValue.partial();
export type LearningSettings = z.output<typeof learningSettingsValue>;
export const defaultLearningSettings: LearningSettings = { autoApply: true, paused: false, dailyCap: 20, reviewModel: null, reviewReasoning: null };

export type LearningSettingsState = LearningSettings & { reviewsToday: number; effectiveModel: string | null };

export const learningItemHref = (id: string) => `#/learning?item=${encodeURIComponent(id)}`;
