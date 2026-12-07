import { loadDeckExport } from '@difm/documents/react';
import { invoke } from '../bridge.ts';
import type { ChartSource, DeckExportFormat, DecksBridge, SlideDeck } from '@difm/contracts';

export async function renderDeck(_bridge: DecksBridge, deck: SlideDeck, format: DeckExportFormat, slideId?: string) {
  const exporter = await loadDeckExport();
  return exporter.renderDeck(slideAssets, deck, format, slideId);
}

export const slideAssets = {
  image: (reference: string) => invoke('deck.image', { reference }),
  chart: (source: ChartSource) => invoke('deck.chart', { source }),
};
