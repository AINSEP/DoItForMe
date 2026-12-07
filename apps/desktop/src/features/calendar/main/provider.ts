import { z } from 'zod';
import { googleEvent } from '../contracts/index.ts';

export const providerPage = z.object({
  events: z.array(googleEvent), nextPageToken: z.string().min(1).max(2048).nullable(),
});
export const draftId = z.object({ eventId: z.string().min(1).max(512) });
