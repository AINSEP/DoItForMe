import type { SlideExportControls } from '../ports.js';
import { deckExportMime, deckExportName, type DeckExportFormat, type SlideDeck } from '@difm/contracts';
import { renderDeck } from '@jini-ai/office/slides/react';

export type ExportFormat = DeckExportFormat;
// The shared engine draws every export and settles the PowerPoint writer's Node and bundler interop.
export { renderDeck };

export async function downloadDeck(controls: SlideExportControls, deck: SlideDeck, format: ExportFormat, slideId?: string) {
  const saved = await controls.exportDeck({ id: deck.id, revision: deck.revision, format, slideId });
  if ('bytes' in saved) {
    controls.deliverDownload(new Blob([new Uint8Array(saved.bytes)], { type: deckExportMime[format] }), saved.name);
    return;
  }
  const blob = await renderDeck(controls.slideAssets, saved, format, slideId);
  const position = slideId ? saved.slides.findIndex(({ id }) => id === slideId) + 1 : 1;
  controls.deliverDownload(blob, deckExportName(saved.title, format, position));
}
