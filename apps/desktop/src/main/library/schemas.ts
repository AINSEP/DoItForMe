import { libraryKinds } from '@difm/library';
import { z } from 'zod';

export const libraryTags = z.array(z.string().max(48)).max(20);
export const librarySearch = {
  query: z.string().max(240).optional(), tag: z.string().max(48).optional(),
  kinds: z.array(z.enum(libraryKinds)).max(4).optional(),
};
