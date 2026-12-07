import { z } from 'zod';

export const editorAddress = z.strictObject({ id: z.uuid(), node: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/u).optional() });
export const sheetName = z.string().trim().min(1).max(31).regex(/^[^\\/*?:[\]]+$/u);
export const a1Range = z.string().trim().regex(/^\$?[A-Z]{1,3}\$?[1-9][0-9]{0,4}(?::\$?[A-Z]{1,3}\$?[1-9][0-9]{0,4})?$/iu);
