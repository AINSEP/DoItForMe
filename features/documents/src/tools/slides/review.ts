import { CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import { deckCapture, deckMarkupSave, deckPreview, isHtmlDeck, slideSize } from '@difm/contracts';
import { command, type DesktopRegistry } from '../command.js';
import type { SlideDocuments } from '../../core/slide-ports.js';
import type { SlideRenderer } from '../../core/slide-ports.js';
import type { SlideMarkups } from '../../core/slide-markups.js';
import type { DeckStore } from '../../core/deck-store.js';

function targetSlide(store: DeckStore, input: { id: string; revision: number; slideId: string }) {
  const deck = store.get(input);
  if (deck.revision !== input.revision) throw new CommandRefusal('INPUT', 'The deck changed. Use its latest saved revision and retry.');
  const index = deck.slides.findIndex(({ id }) => id === input.slideId);
  if (index < 0) throw new CommandRefusal('INPUT', 'This slide is unavailable.');
  return { deck, index };
}

const screenshotReply = z.strictObject({ dataUrl: z.string(), width: z.literal(slideSize.width), height: z.literal(slideSize.height) });
const mediaReply = z.strictObject({ content: z.array(z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('image'), mimeType: z.string(), data: z.string(), title: z.string() }),
  z.strictObject({ type: z.literal('text'), text: z.string() }),
])) });

export function registerSlideReview({ registry, store, documents, markups, renderer }: {
  registry: DesktopRegistry; store: DeckStore; documents: SlideDocuments; markups: SlideMarkups; renderer: SlideRenderer;
}) {
  registry.register(command({ id: 'deck.preview', description: 'Render a sandboxed slide document for the editor, with optional unsaved slide fields.',
    input: deckPreview, output: z.string(), uiOnly: true, risk: 'read', apply: (input) => {
      const { deck, index } = targetSlide(store, input);
      return documents(deck, index, input.draft);
    } }));
  registry.register(command({ id: 'deck.capture', description: 'View an HTML-deck slide as a PNG for visual review. Set markup:true to read an existing annotated image and its notes.',
    input: deckCapture, output: z.union([screenshotReply, mediaReply]), risk: 'read', apply: async (input, caller) => {
      const { deck, index } = targetSlide(store, input);
      if (input.markup) {
        const markup = markups.get(input);
        if (!markup) throw new CommandRefusal('INPUT', 'This slide has no saved markup yet.');
        return { content: [imageContent(markup.data, 'Slide markup'), { type: 'text' as const, text: `Markup on deck revision ${markup.revision}. Notes: ${markup.note.trim() || '(none)'}` }] };
      }
      if (!isHtmlDeck(deck)) throw new CommandRefusal('INPUT', 'Capture is available for HTML decks. Use deck.export with format png for a structured deck.');
      const png = await renderer.capture(await documents(deck, index), caller.signal);
      const dataUrl = `data:image/png;base64,${png}`;
      if (caller.actor === 'user') return { dataUrl, ...slideSize };
      return { content: [imageContent(dataUrl, deck.slides[index]!.content.title || `Slide ${index + 1}`),
        { type: 'text' as const, text: `Slide ${index + 1} of ${deck.slides.length}, ${input.slideId}, deck revision ${deck.revision}.` }] };
    } }));
  registry.register(command({ id: 'deck.save_markup', description: 'Save a PNG or JPEG markup image and review note for a slide at the current deck revision.',
    example: { id: '00000000-0000-4000-8000-000000000001', slideId: '00000000-0000-4000-8000-000000000001', revision: 1,
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYxQAAAAASUVORK5CYII=', note: 'Review note' },
    input: deckMarkupSave, output: z.strictObject({ saved: z.literal(true) }), risk: 'local-reversible', apply: (input) => {
      targetSlide(store, input);
      markups.save(input);
      return { saved: true as const };
    } }));
}

function imageContent(dataUrl: string, title: string) {
  const match = /^data:(image\/[a-z]+);base64,(.*)$/su.exec(dataUrl);
  if (!match) throw new CommandRefusal('INPUT', 'This image could not be read.');
  return { type: 'image' as const, mimeType: match[1]!, data: match[2]!, title };
}
