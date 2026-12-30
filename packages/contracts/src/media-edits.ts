import { z } from 'zod';

export const outputImage = z.enum(['png', 'jpeg', 'webp', 'avif']);
const dimension = z.number().int().min(1).max(8192);
const coordinate = z.number().int().min(0).max(8191);
export const mediaEdit = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('crop'), left: coordinate, top: coordinate, width: dimension, height: dimension }),
  z.strictObject({ op: z.literal('rotate'), degrees: z.union([z.literal(90), z.literal(180), z.literal(270), z.literal(-90)]) }),
  z.strictObject({ op: z.literal('resize'), width: dimension, height: dimension.optional(), fit: z.enum(['inside', 'contain', 'cover', 'fill']).optional() }),
  z.strictObject({ op: z.literal('convert'), format: outputImage }),
  z.strictObject({ op: z.literal('rename'), name: z.string().trim().min(1).max(240).regex(/^[^\\/\x00-\x1f]+$/u) }),
  z.strictObject({ op: z.literal('tag'), tags: z.array(z.string().trim().min(1).max(48)).max(20), replace: z.boolean().optional() }),
]);
export type MediaEdit = z.infer<typeof mediaEdit>;
export type MediaPreviewChange = {
  previewId: string; name: string; tags: string[]; operation: MediaEdit['op']; thumbnail?: Uint8Array; width?: number; height?: number;
};
export type MediaEditState = {
  revision: string; width?: number; height?: number; canUndo: boolean; preview?: MediaPreviewChange;
};
