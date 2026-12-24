import { z } from 'zod';

/** What a command returns when the assistant is meant to look at a picture: the image block first, then what it shows. */
export const imageReply = z.strictObject({ content: z.array(z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('image'), mimeType: z.string(), data: z.string(), title: z.string() }),
  z.strictObject({ type: z.literal('text'), text: z.string() }),
])) });
