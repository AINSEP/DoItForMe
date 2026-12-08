import type { DeckExportFormat, SlideDeck } from '../contracts/slides.ts';
import { createLiveDocumentExchange as createExchange } from './composition/bridges/chat-adapters.ts';

export const createLiveDocumentExchange = createExchange<SlideDeck, DeckExportFormat>;
export type RequestLiveDocument = ReturnType<typeof createLiveDocumentExchange>['request'];
export type SaveLiveDocument = ReturnType<typeof createLiveDocumentExchange>['save'];
export type RenderDeck = ReturnType<typeof createLiveDocumentExchange>['renderDeck'];
export type OperateLivePage = ReturnType<typeof createLiveDocumentExchange>['pageControl'];
