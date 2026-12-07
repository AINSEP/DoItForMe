import { z } from 'zod';
import { pageContextSnapshot } from '../features/first-call/contracts/index.ts';
import { docSelection, editorAddress, editorRevision } from './embedded-editors.ts';
import { type DeckExportFormat, type SlideDeck } from './slides.ts';
import type { LiveEditorRead } from '../features/office-session/contracts/index.ts';

export const liveDocumentEvent = 'difm.live-document';

const html = z.string().max(4_000_000);
const token = z.uuid();
export const maxDeckExportBytes = 64 * 1024 * 1024;
const snapshot = z.strictObject({
  revision: editorRevision, storedRevision: editorRevision, dirty: z.boolean(), html, selection: docSelection.optional(),
});
export const liveDocumentCall = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('read'), token }),
  z.strictObject({ type: z.literal('reply'), token, snapshot: snapshot.nullable() }),
  z.strictObject({ type: z.literal('saved'), token, storedRevision: editorRevision }),
  z.strictObject({ type: z.literal('exported'), token, bytes: z.instanceof(Uint8Array)
    .refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= maxDeckExportBytes, 'The slide export exceeds its file size limit.') }),
  z.strictObject({ type: z.literal('failed'), token, error: z.string().max(1000) }),
  z.strictObject({ type: z.literal('page-reply'), token, result: z.unknown(), snapshot: pageContextSnapshot.optional() }),
]);
export type LiveDocumentCall = z.infer<typeof liveDocumentCall>;
export type LiveDocumentSnapshot = z.infer<typeof snapshot>;
export type LiveDocumentOperation = LiveEditorRead | ({ address: z.infer<typeof editorAddress> } & (
  { type: 'update'; revision: number; html: string }
  | { type: 'save'; revision?: number; storedRevision: number }
));
export type DeckRenderOperation = { type: 'exportDeck'; deck: SlideDeck; format: DeckExportFormat; slideId?: string };
export type LivePageOperation = { type: 'page-control'; capabilityId: string; input: Record<string, unknown> };
export type LiveWorkspaceOperation = LiveDocumentOperation | DeckRenderOperation | LivePageOperation | { type: 'context' };
export type TimedLiveDocumentOperation = LiveWorkspaceOperation & { expiresAt: number };
