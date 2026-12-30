import { z } from 'zod';
import { pageContextSnapshot } from './page-context.ts';
import { editorAddress } from './editor-address.ts';
import { editorRevision, type LiveEditorRead } from './office.ts';


export const liveDocumentEvent = 'difm.live-document';

export const docSelection = z.strictObject({ from: z.number().int().nonnegative(), to: z.number().int().nonnegative(), text: z.string().max(40_000) });

const html = z.string().max(4_000_000);
const token = z.uuid();
// Names the reply that asked, so several replying chats never share an editor exchange.
const runId = z.string().min(1).max(200).optional();
export const maxDeckExportBytes = 64 * 1024 * 1024;
const snapshot = z.strictObject({
  revision: editorRevision, storedRevision: editorRevision, dirty: z.boolean(), html, selection: docSelection.optional(),
});
export const liveDocumentCall = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('read'), token, runId }),
  z.strictObject({ type: z.literal('reply'), token, runId, snapshot: snapshot.nullable() }),
  z.strictObject({ type: z.literal('saved'), token, runId, storedRevision: editorRevision }),
  z.strictObject({ type: z.literal('exported'), token, runId, bytes: z.instanceof(Uint8Array)
    .refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= maxDeckExportBytes, 'The slide export exceeds its file size limit.') }),
  z.strictObject({ type: z.literal('failed'), token, runId, error: z.string().max(1000) }),
  z.strictObject({ type: z.literal('page-reply'), token, runId, result: z.unknown(), snapshot: pageContextSnapshot.optional() }),
]);
export type LiveDocumentCall = z.infer<typeof liveDocumentCall>;
export type LiveDocumentSnapshot = z.infer<typeof snapshot>;
export type LiveDocumentOperation = LiveEditorRead | ({ address: z.infer<typeof editorAddress> } & (
  { type: 'update'; revision: number; html: string }
  | { type: 'save'; revision?: number; storedRevision: number }
));
export type DeckRenderOperation<Deck, Format extends string> = { type: 'exportDeck'; deck: Deck; format: Format; slideId?: string };
export type LivePageOperation = { type: 'page-control'; capabilityId: string; input: Record<string, unknown> };
export type LiveWorkspaceOperation<Deck, Format extends string> = LiveDocumentOperation | DeckRenderOperation<Deck, Format> | LivePageOperation;
export type TimedLiveDocumentOperation<Deck, Format extends string> = LiveWorkspaceOperation<Deck, Format> & { expiresAt: number };

export const offScreenChatMessage = 'This chat is not on screen, so it cannot move or change the page the owner is looking at. Ask the owner to open this chat, then retry.';

/**
 * Asked before a main-process command moves the page. Only the app window knows which chat is on screen, so it
 * refuses this probe for any other. Switching chats closes the previous chat's pane, so a background chat often gets
 * no answer at all: every failure is a no. Unattended runs have no window.
 */
export async function chatMayMovePage(scope: {
  scheduled?: unknown; channelMessage?: unknown;
  pageControl?: (input: Omit<LivePageOperation, 'type'>, signal?: AbortSignal) => Promise<unknown>;
} | null | undefined, signal?: AbortSignal) {
  if (scope?.scheduled || scope?.channelMessage) return false;
  const probe = async () => scope?.pageControl?.({ capabilityId: 'page.context', input: { toMove: true } }, signal);
  const [answer] = await Promise.allSettled([probe()]);
  if (answer.status === 'fulfilled') return true;
  signal?.throwIfAborted();
  return false;
}
