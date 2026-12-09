import { z } from 'zod';

export const askChoiceToolId = 'assistant_ask_choice';
export const choiceUriPrefix = 'ui://difm/choice/';

export const choiceAnswer = z.strictObject({
  conversationId: z.string().regex(/^[\w-]{1,80}$/u),
  answer: z.strictObject({
    __exchangeId: z.uuid(),
    __dismissed: z.literal(true).optional(),
    choice: z.string().max(500).optional(),
    selections: z.array(z.string().max(500)).max(20).optional(),
    customAnswer: z.string().max(4_000).optional(),
  }),
});
export type ChoiceAnswer = z.infer<typeof choiceAnswer>;
