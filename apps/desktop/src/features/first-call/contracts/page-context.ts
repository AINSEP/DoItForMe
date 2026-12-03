import { z } from 'zod';
import { assistantContext } from '../../../contracts/assistant-context.ts';
import { workspaceContext } from '../../../contracts/workspace-context.ts';

const id = z.uuid();
const revision = z.union([z.number().int().nonnegative(), z.iso.datetime()]).nullable();
export const contextEntity = z.strictObject({
  kind: z.enum(['task', 'note', 'pdf', 'pdf-field', 'slide', 'library', 'doc', 'sheet', 'view']),
  id, revision, parentId: id.optional(), page: z.number().int().positive().optional(),
  node: z.string().max(64).optional(), title: z.string().max(240).optional(),
  reference: z.string().max(60).optional(),
});
export type ContextEntity = z.infer<typeof contextEntity>;

export const libraryFilters = z.strictObject({
  query: z.string().max(240), tag: z.string().max(240), offset: z.number().int().nonnegative(),
  kinds: z.array(z.enum(['image', 'video', 'document', 'other'])).max(4).optional(),
});
export type LibraryFilters = z.infer<typeof libraryFilters>;

const workspaceSnapshot = z.strictObject({
  route: z.string().max(320).regex(/^#\/[\w/?=&-]*$/u),
  tab: z.string().max(24).nullable(),
  workspace: workspaceContext.optional(), assistant: assistantContext.optional(),
  selection: contextEntity.optional(),
  visibleEntities: z.array(contextEntity).max(30),
  libraryFilters: libraryFilters.optional(),
});
export const pageContextSnapshot = workspaceSnapshot.extend({ previousWorkspace: workspaceSnapshot.optional() });
export type PageContextSnapshot = z.infer<typeof pageContextSnapshot>;
