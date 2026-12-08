import type { DeckExportFormat, SlideDeck } from './slides.ts';
import type * as Chat from '@difm/contracts';
export { liveDocumentEvent, maxDeckExportBytes, liveDocumentCall } from '@difm/contracts';
export type { LiveDocumentCall, LiveDocumentSnapshot, LiveDocumentOperation, LivePageOperation } from '@difm/contracts';
export type DeckRenderOperation = Chat.DeckRenderOperation<SlideDeck, DeckExportFormat>;
export type LiveWorkspaceOperation = Chat.LiveWorkspaceOperation<SlideDeck, DeckExportFormat>;
export type TimedLiveDocumentOperation = Chat.TimedLiveDocumentOperation<SlideDeck, DeckExportFormat>;
