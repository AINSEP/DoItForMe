import { loadDeckExport } from '@difm/documents/react';
import { slideAssets } from './documents.tsx';
import type { DeckExportFormat, DecksBridge, SlideDeck } from '@difm/contracts';

export async function renderDeck(_bridge: DecksBridge, deck: SlideDeck, format: DeckExportFormat, slideId?: string) {
  const exporter = await loadDeckExport();
  return exporter.renderDeck(slideAssets, deck, format, slideId);
}
