import { z } from 'zod';

export const audioVoice = z.object({ id: z.string().trim().max(160).min(1), label: z.string().trim().min(1).max(160) });
