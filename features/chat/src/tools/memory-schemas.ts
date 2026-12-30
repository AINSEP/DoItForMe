import { memoryKinds, memoryQueryLimit, memoryTextLimit } from '@difm/memory/model';
import { z } from 'zod';

const id = z.uuid();
const query = z.string().max(memoryQueryLimit);
export const memoryDraftInput = z.strictObject({ text: z.string().min(1).max(memoryTextLimit), kind: z.enum(memoryKinds) });
const scopedDraft = memoryDraftInput.extend({ conversationId: z.string().max(120).optional() });
export const memorySearchInput = z.strictObject({ query: query.trim().min(1) });
export const memorySummaryOutput = z.strictObject({
  saved: z.int().nonnegative(),
  pending: z.int().nonnegative(),
  previews: z.array(z.string()).max(3),
  recall: z.strictObject({ used: z.int().nonnegative(), limit: z.int().positive() }),
});
export const memoryListInput = z.strictObject({
  state: z.enum(['accepted', 'candidate']), query, offset: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});

export const memoryMutationInput = z.discriminatedUnion('action', [
  scopedDraft.extend({ action: z.literal('create') }),
  scopedDraft.extend({ action: z.literal('edit'), id }),
  z.strictObject({ action: z.literal('delete'), id }),
  z.strictObject({ action: z.literal('pin'), id, pinned: z.boolean() }),
  z.strictObject({ action: z.literal('decide'), id, accept: z.boolean() }),
]);
