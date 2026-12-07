import type { DeckExportFormat, SlideDeck } from '../contracts/slides.ts';
import { ChatAgUiTurn as ChatTurn } from './composition/bridges/chat-adapters.ts';

export const ChatAgUiTurn = ChatTurn<SlideDeck, DeckExportFormat>;
export type ChatAgUiTurn = InstanceType<typeof ChatAgUiTurn>;
