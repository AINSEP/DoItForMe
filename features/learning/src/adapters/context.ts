import { LearningError } from '../core/learning-error.js';
import type { LearningEvent } from '@difm/contracts/learning';
import type { MemoryKindName } from '../core/policy.js';
import type { LearningStore } from './store.js';



export type Draft = { text: string; kind: MemoryKindName; conversationId?: string };
/** The slice of the Memory service learning needs. Writes go through it so its write policy always applies. */
export interface LearningMemory {
  propose(input: { runId: string; draft: Draft }): { status: 'duplicate' } | { status: 'pending'; id: string };
  decide(input: { id: string; accept: boolean }): void;
  edit(input: Draft & { id: string }): void;
  delete(input: { id: string }): void;
}
/** The slice of the skill store learning needs. */
export interface LearningSkills {
  /** Undefined when there is no saved version or the skill is archived. */
  current(key: string): { versionId: string; name: string; text: string } | undefined;
  /** True when any skill, installed or learned, already has this name. */
  taken(name: string): boolean;
  /** Saves the proposal and returns the version it replaced, or null for a new skill. */
  accept(reviewId: string): { previousVersionId: string | null };
  /** The same, after the checks an installed skill needs before the person accepts a change to it. */
  acceptReviewed(reviewId: string): Promise<{ previousVersionId: string | null }>;
  reject(reviewId: string): void;
  restore(input: { key: string; versionId: string; expectedVersionId: string }): void;
  archive(input: { key: string; expectedVersionId: string }): void;
  unarchive(input: { key: string; expectedVersionId: string }): void;
  /** The saved text of a skill, archived or not. */
  find(key: string): { versionId: string; text: string; archived: boolean } | undefined;
  /** Active skills from chats. lastActiveAt is the latest of its last use and its last new version. */
  learned(): { key: string; text: string; lastActiveAt: number; useCount: number }[];
}
export type LearningContext = { store: LearningStore; memory: LearningMemory; now: () => number; newId: () => string; changed: () => void; skills?: LearningSkills };

/** Either how to undo a change, or why it cannot be undone. */
export type UndoPlan = { apply: () => void; refusal?: undefined } | { refusal: string; apply?: undefined };

export function eventOf({ store }: LearningContext, id: string) {
  const event = store.get(id);
  if (!event) throw new LearningError('That learning entry no longer exists.');
  return event;
}

type NewEvent = Partial<LearningEvent> & Pick<LearningEvent, 'action' | 'targetKey' | 'status' | 'trigger'>;
export function recordEvent({ store, now, newId }: LearningContext, input: NewEvent) {
  const id = newId();
  return store.insert({ id, groupId: id, kind: 'memory', beforeText: null, afterText: null, risk: 'safe', riskReasons: [], sourceRunId: null,
    sourceConversationId: null, sourceMessageId: null, createdAt: now(), decidedAt: input.status === 'pending' ? null : now(), undoOf: null, ...input });
}

export function isCredentialError(error: unknown): error is Error & { code: 'memory-credential' } {
  return error instanceof Error && 'code' in error && error.code === 'memory-credential';
}

export function memoryWriteMessage(error: unknown, fallback: string) {
  if (isCredentialError(error) && 'userMessage' in error && typeof error.userMessage === 'string') return error.userMessage;
  return error instanceof Error ? error.message : fallback;
}

export function guarded(work: () => void) {
  try { work(); } catch (error) { throw new LearningError(memoryWriteMessage(error, 'The memory write failed.')); }
}
