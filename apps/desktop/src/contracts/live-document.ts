import { z } from 'zod';
import { docSelection, editorAddress, editorRevision } from './embedded-editors.ts';

export const liveDocumentEvent = 'difm.live-document';

const html = z.string().max(4_000_000);
const token = z.uuid();
export const liveDocumentCall = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('read'), token }),
  z.strictObject({ type: z.literal('reply'), token, snapshot: z.strictObject({ revision: editorRevision, html, selection: docSelection.optional() }).nullable() }),
]);
export type LiveDocumentCall = z.infer<typeof liveDocumentCall>;
export type LiveDocumentSnapshot = NonNullable<Extract<LiveDocumentCall, { type: 'reply' }>['snapshot']>;
export type LiveDocumentOperation = { address: z.infer<typeof editorAddress> } & (
  { type: 'read' } | { type: 'update'; revision: number; html: string }
);
export type TimedLiveDocumentOperation = LiveDocumentOperation & { expiresAt: number };
