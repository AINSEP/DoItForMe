import { noteQuery, stickyBounds, stickyColor, stickyTextLimit, type StickyNote } from '@difm/notes';
import { z } from 'zod';

export const stickyId = z.strictObject({ id: z.uuid() });
export const stickyText = z.string().max(stickyTextLimit);
export const stickyEdit = z.strictObject({ text: stickyText, revision: z.number().int().positive() });

export type StickiesPage = { items: StickyNote[]; total: number; desktopAvailable: boolean };

export const stickyWindowChannels = {
  read: 'difm:stickies:window-read',
  edit: 'difm:stickies:window-edit',
  close: 'difm:stickies:window-close',
  changed: 'difm:stickies:window-changed',
} as const;

export type StickyWindowBridge = {
  read: () => Promise<StickyNote>;
  edit: (input: z.infer<typeof stickyEdit>) => Promise<StickyNote>;
  close: () => Promise<unknown>;
  onChanged: (listener: () => void) => () => void;
};

export const stickyWindowBounds = stickyId.extend({ bounds: stickyBounds.optional() });
export const stickyPatch = stickyId.extend({
  text: stickyText.optional(), revision: stickyEdit.shape.revision.optional(), color: stickyColor.optional(),
}).refine(({ text, revision, color }) => (text !== undefined || color !== undefined) && (text === undefined || revision !== undefined),
  'Supply a color or text with the current revision.');

export const stickiesListInput = z.strictObject({
  ...noteQuery.partial().shape, ...stickyId.partial().shape, offset: z.number().int().nonnegative().optional(),
});
export const stickyCreateInput = z.strictObject({ text: stickyText.default(''), color: stickyColor.default('yellow') });
export const stickyMoveInput = stickyId.extend({ position: z.number().int().positive() });
