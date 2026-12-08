import { z } from 'zod';
import { chatSearchLimit, chatFileReference, maxChatFiles } from '@difm/contracts';

export const chatReferencesInput = z.strictObject({ conversationId: z.string().regex(/^[\w-]{1,80}$/u) });
export const chatSearchInput = z.strictObject({
  query: z.string().trim().max(chatSearchLimit),
  conversationId: z.string().min(1).max(120).optional(),
});


export const chatNoteReference = /^NOTE:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
export const chatReferenceGrant = chatReferencesInput.extend({
  references: z.array(z.string().refine((value) => chatFileReference.test(value) || chatNoteReference.test(value))).max(maxChatFiles),
});
