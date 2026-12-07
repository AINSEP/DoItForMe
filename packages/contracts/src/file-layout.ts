import { z } from 'zod';

export const folderTreeWidth = { min: 224, max: 520, initial: 288 } as const;
export const savedFolderTreeWidth = z.number().int().min(folderTreeWidth.min).max(folderTreeWidth.max);

export const navigationLayout = z.strictObject({
  collapsed: z.boolean(),
  normalCollapsed: z.boolean(),
  filesPage: z.boolean(),
  filesPinned: z.boolean(),
  narrow: z.boolean(),
});
export type NavigationLayout = z.infer<typeof navigationLayout>;

export const folderTreeLayout = z.strictObject({
  preferredWidth: savedFolderTreeWidth,
  visibleWidth: z.number().int().positive().nullable(),
  resizable: z.boolean(),
});

export type FolderTreePreferences = { width: number; setWidth: (width: number) => void };
