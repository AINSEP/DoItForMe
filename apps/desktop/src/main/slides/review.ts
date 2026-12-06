import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { deckCapture, deckMarkupSave, deckPreview, isHtmlDeck, slideSize } from '../../contracts/slides.ts';
import { command, type DesktopRegistry } from '../commands/service.ts';
import { imageContent } from '../design/images.ts';
import type { SlideDocuments } from './html.ts';
import { captureSlide } from './render.ts';
import type { DeckStore } from './store.ts';

function openMarkups(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS office_slide_review_markups (
    deck_id TEXT NOT NULL, slide_id TEXT NOT NULL, revision INTEGER NOT NULL, data TEXT NOT NULL, note TEXT NOT NULL,
    PRIMARY KEY(deck_id, slide_id)
  ) STRICT`);
  const write = db.prepare('INSERT OR REPLACE INTO office_slide_review_markups (deck_id, slide_id, revision, data, note) VALUES (?, ?, ?, ?, ?)');
  const read = db.prepare('SELECT revision, data, note FROM office_slide_review_markups WHERE deck_id = ? AND slide_id = ?');
  return {
    save: ({ id, slideId, revision, dataUrl, note }: z.infer<typeof deckMarkupSave>) => { write.run(id, slideId, revision, dataUrl, note); },
    get: ({ id, slideId }: z.infer<typeof deckCapture>) => read.get(id, slideId) as { revision: number; data: string; note: string } | undefined,
  };
}

function targetSlide(store: DeckStore, input: { id: string; revision: number; slideId: string }) {
  const deck = store.get(input);
  if (deck.revision !== input.revision) throw new Error('The deck changed. Use its latest saved revision and retry.');
  const index = deck.slides.findIndex(({ id }) => id === input.slideId);
  if (index < 0) throw new Error('This slide is unavailable.');
  return { deck, index };
}

const screenshotReply = z.strictObject({ dataUrl: z.string(), width: z.literal(slideSize.width), height: z.literal(slideSize.height) });
const mediaReply = z.strictObject({ content: z.array(z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('image'), mimeType: z.string(), data: z.string(), title: z.string() }),
  z.strictObject({ type: z.literal('text'), text: z.string() }),
])) });

export function registerSlideReview({ registry, store, documents, db }: {
  registry: DesktopRegistry; store: DeckStore; documents: SlideDocuments; db: DatabaseSync;
}) {
  const markups = openMarkups(db);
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
        if (!markup) throw new Error('This slide has no saved markup yet.');
        return { content: [imageContent(markup.data, 'Slide markup'), { type: 'text' as const, text: `Markup on deck revision ${markup.revision}. Notes: ${markup.note.trim() || '(none)'}` }] };
      }
      if (!isHtmlDeck(deck)) throw new Error('Capture is available for HTML decks. Use deck.export with format png for a structured deck.');
      const png = await captureSlide(await documents(deck, index), caller.signal);
      const dataUrl = `data:image/png;base64,${png}`;
      if (caller.actor === 'user') return { dataUrl, ...slideSize };
      return { content: [imageContent(dataUrl, deck.slides[index]!.content.title || `Slide ${index + 1}`),
        { type: 'text' as const, text: `Slide ${index + 1} of ${deck.slides.length}, ${input.slideId}, deck revision ${deck.revision}.` }] };
    } }));
  registry.register(command({ id: 'deck.save_markup', description: 'Save a PNG or JPEG markup image and review note for a slide at the current deck revision.',
    input: deckMarkupSave, output: z.strictObject({ saved: z.literal(true) }), risk: 'local-reversible', apply: (input) => {
      targetSlide(store, input);
      markups.save(input);
      return { saved: true as const };
    } }));
}
