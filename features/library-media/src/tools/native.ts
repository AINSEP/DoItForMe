import { z } from 'zod';
import type { Caller } from '@difm/commands';

export const nativeOutput = { output: z.unknown(), outputSchema: {}, uiOnly: true } as const;
export type LibraryAccess<C extends Caller> = (caller: C) => { chatId?: string; interactive?: boolean; approved?: readonly string[] };
