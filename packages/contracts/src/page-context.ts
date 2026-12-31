import { z } from 'zod';
import { assistantContext } from './assistant-context.ts';
import { workspaceContext } from './workspace-context.ts';
import { dashboardSummary } from './dashboard.ts';
import { folderTreeLayout, navigationLayout } from './file-layout.ts';

const id = z.uuid();
const calendarEvent = z.strictObject({ kind: z.literal('calendar-event'), id: z.string().min(1).max(512),
  revision: z.string().min(1).max(512).nullable(), title: z.string().max(240).optional(),
  node: z.string().max(64).optional(),
});
const revision = z.union([z.number().int().nonnegative(), z.iso.datetime()]).nullable();
const workspaceEntity = z.strictObject({
  kind: z.enum(['task', 'note', 'pdf', 'pdf-field', 'slide', 'library', 'doc', 'sheet', 'view', 'schedule', 'watch']),
  id, revision, parentId: id.optional(), page: z.number().int().positive().optional(),
  node: z.string().max(64).optional(), title: z.string().max(240).optional(),
  reference: z.string().max(60).optional(),
});
export const contextEntity = z.discriminatedUnion('kind', [workspaceEntity, calendarEvent]);
export type ContextEntity = z.infer<typeof contextEntity>;

export const libraryFilters = z.strictObject({
  query: z.string().max(240), tag: z.string().max(240), offset: z.number().int().nonnegative(),
  kinds: z.array(z.enum(['image', 'video', 'document', 'other'])).max(4).optional(),
});
export type LibraryFilters = z.infer<typeof libraryFilters>;

const workspaceSnapshot = z.strictObject({
  route: z.string().max(320).regex(/^#?\/(?!\/)[\w:/?=&%-]*$/u),
  tab: z.string().max(24).nullable(),
  workspace: workspaceContext.optional(), assistant: assistantContext.optional(),
  selection: contextEntity.optional(),
  visibleEntities: z.array(contextEntity).max(30),
  libraryFilters: libraryFilters.optional(),
  dashboard: dashboardSummary.optional(),
  navigation: navigationLayout.optional(),
  folderTree: folderTreeLayout.optional(),
});
export const pageContextSnapshot = workspaceSnapshot.extend({
  routeRecords: z.array(z.strictObject({ family: z.string(), id: z.string(), slug: z.string() })).max(16).optional(),
  previousWorkspace: workspaceSnapshot.optional(),
  pageHistory: z.strictObject({ canGoBack: z.boolean(), canGoForward: z.boolean() }).optional(),
  assistantDockOpen: z.boolean().optional(),
});
export type PageContextSnapshot = z.infer<typeof pageContextSnapshot>;
