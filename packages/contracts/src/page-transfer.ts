import { z } from 'zod';
import { collectionSchema } from './records.ts';
import type { ViewDraft } from './view-draft.ts';

export const pageBundle = z.strictObject({
  format: z.literal('difm-page'), version: z.literal(1), draft: z.unknown(),
  collections: z.record(z.string().regex(/^collection-[1-9]\d*$/u), collectionSchema),
});
export const importChoices = z.strictObject({
  collections: z.record(z.string(), z.union([z.uuid(), z.literal('new')])),
  references: z.record(z.string(), z.string().trim().min(1).max(128)),
});
export type PageBundle = Omit<z.infer<typeof pageBundle>, 'draft'> & { draft: ViewDraft };
export type ImportChoices = z.infer<typeof importChoices>;
export type PageDependency = { key: string; label: string; needsMapping: boolean; issue?: string };
export type ImportReview = {
  token: string; title: string; components: string[];
  collections: { key: string; schema: z.infer<typeof collectionSchema>; compatible: { id: string; title: string }[] }[];
  dependencies: PageDependency[];
};
