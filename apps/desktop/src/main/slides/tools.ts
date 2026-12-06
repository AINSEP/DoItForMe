import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import type { SurfaceEmitter } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { emptyInput, registerNativeAction } from '../commands/actions.ts';
import {
  chartSource, chatDeckComponentId, deckAddSlide, deckApplyTheme, deckCreate, deckExport, deckGet, deckRename, deckMoveSlide,
  deckRemoveSlide, deckStyle, deckUndo, deckUpdateSlide, deckTheme, libraryAsset, slideContent, slideLayout,
  type SlideContent, type SlideDeck,
} from '../../contracts/slides.ts';
import type { SlideAssets } from './assets.ts';
import { slidesCraft, slidesPointer } from './guidance.ts';
import { hasHtml } from './html.ts';
import type { DeckStore } from './store.ts';

export const deckGuidance = 'For presentations use deck.create (supply an array of slides to create an outline in one call). ' +
  'For existing decks use deck.list by title, or use the open record ID on the Slides page. Read slide IDs and revision with deck.get, ' +
  'then use deck.add_slide, deck.update_slide, deck.apply_theme or deck.undo. Read a specific slide with deck.get and its slideId. ' +
  'To use a chart or image, use a Library reference shared with this chat. For charts, the range has a label column followed by numeric values. ' +
  'Use invoke with these command IDs. ' + slidesPointer;

type Ports = { store: DeckStore; assets: SlideAssets; navigate?: (page: string) => void };
const catalogId = createLabCatalog({}).catalogId;

function linkedAsset(slide: SlideContent) {
  if (slide.layout === 'image' && slide.image) return { reference: slide.image.reference, kind: 'image' as const };
  if (slide.layout === 'chart' && slide.source) return { reference: slide.source.reference, kind: 'chart' as const };
}

function authorizeSlide(assets: SlideAssets, caller: CommandCaller, content: SlideContent, previous?: SlideContent) {
  if (caller.actor === 'user') return;
  const chatId = caller.chatScope?.libraryChatId;
  if (!chatId) throw new Error('Deck commands require an active chat.');
  const asset = linkedAsset(content);
  if (!asset) return;
  const before = previous && linkedAsset(previous);
  if (before?.reference === asset.reference && before.kind === asset.kind) return;
  assets.authorize(chatId, asset.reference, asset.kind, caller.chatScope?.approvedFileIds);
}

function outline(deck: SlideDeck) {
  const { id, title, theme, revision, canUndo, slides, style } = deck;
  return { id, title, theme, revision, canUndo, ...(style ? { style } : {}), ...(hasHtml(deck) ? { guidance: slidesCraft } : {}),
    slides: slides.map(({ id, content }) => ({ id, title: content.title, layout: content.layout })) };
}

async function emitDeck(emit: SurfaceEmitter, deck: SlideDeck) {
  const surfaceId = randomUUID();
  const messages = [
    { createSurface: { surfaceId, catalogId, surfaceProperties: { [A2UI_DISPLAY_ONLY_PROPERTY]: true } } },
    { updateComponents: { surfaceId, components: [{ id: 'root', component: chatDeckComponentId, deckId: deck.id, title: deck.title }] } },
  ];
  for (const raw of messages) {
    const message = validatedA2uiMessage({ message: { version: 'v1.0', ...raw }, label: 'deck.create', parseAgentMessage: parseAgentToRendererMessage });
    await emit({ channel: 'a2ui', payload: { message } });
  }
  return surfaceId;
}

const summarySchema = deckUndo.extend({ title: z.string(), theme: deckTheme, slideCount: z.number().int() });
const slideSchema = z.strictObject({ id: z.uuid(), content: slideContent });
const outlineSchema = deckUndo.extend({
  title: z.string(), theme: deckTheme, canUndo: z.boolean(), style: deckStyle.optional(), guidance: z.string().optional(),
  slides: z.array(z.strictObject({ id: z.uuid(), title: z.string(), layout: slideLayout })),
});
const fullDeck = outlineSchema.extend({ slides: z.array(slideSchema) });
const editReply = z.union([fullDeck, outlineSchema]);
const editResult = (deck: SlideDeck, caller: CommandCaller) => caller.actor === 'user' ? deck : outline(deck);

function registerDeckReads({ registry, store, assets }: Ports & { registry: DesktopRegistry }) {
  registry.register(command({ id: 'deck.list', description: 'Find Office slide decks by title.',
    input: z.strictObject({ query: z.string().max(120).optional(), offset: z.number().int().nonnegative().optional() }),
    output: z.union([z.array(summarySchema), z.strictObject({ decks: z.array(summarySchema), nextOffset: z.number().nullable() })]),
    risk: 'read', apply: ({ query = '', offset = 0 }, caller) => {
      const decks = store.list();
      if (caller.actor === 'user') return decks;
      const matches = decks.filter(({ title }) => title.toLowerCase().includes(query.trim().toLowerCase()));
      return { decks: matches.slice(offset, offset + 25), nextOffset: matches.length > offset + 25 ? offset + 25 : null };
    } }));
  registry.register(command({ id: 'deck.get', description: 'Read a deck outline, or read one slide by slideId.',
    input: deckGet.extend({ slideId: z.uuid().optional() }),
    output: z.union([fullDeck, outlineSchema, deckUndo.extend({ slide: slideSchema })]),
    risk: 'read', apply: ({ id, slideId }, caller) => {
      const deck = store.get({ id });
      if (caller.actor === 'user') return deck;
      if (!slideId) return outline(deck);
      const slide = deck.slides.find((item) => item.id === slideId);
      if (!slide) throw new Error('This slide is unavailable.');
      return { id, revision: deck.revision, slide };
    } }));
  registry.register(command({ id: 'deck.export', description: 'Read the requested deck revision for PDF or PPTX export.',
    input: deckExport, output: fullDeck, risk: 'read', uiOnly: true, apply: ({ id, revision }) => {
      const deck = store.get({ id });
      if (deck.revision !== revision) throw new Error('The deck changed. Load the latest revision and export again.');
      return deck;
    } }));
  registry.register(command({ id: 'deck.chart', description: 'Read a chart range from a Library spreadsheet.',
    input: z.strictObject({ source: chartSource }), uiOnly: true, risk: 'read',
    output: z.strictObject({ series: z.string(), points: z.array(z.strictObject({ label: z.string(), value: z.number() })) }),
    apply: ({ source }) => assets.chart(source) }));
  registerNativeAction(registry, { id: 'deck.image', description: 'Read a slide image from Library.',
    input: emptyInput.extend({ reference: libraryAsset }), risk: 'read', apply: ({ reference }) => assets.image(reference) });
}

export function registerDeckCommands({ registry, store, assets, navigate }: Ports & { registry: DesktopRegistry }) {
  registerDeckReads({ registry, store, assets });
  registry.register(command({ id: 'deck.create', description: 'Create a saved deck and place a live preview in the current chat.',
    input: deckCreate, output: z.union([fullDeck, outlineSchema.extend({ surfaceId: z.uuid().optional(), notice: z.string().optional() })]),
    risk: 'local-reversible', apply: async (data, caller) => {
      for (const content of data.slides ?? []) authorizeSlide(assets, caller, content);
      const deck = store.create(data);
      if (caller.actor === 'user') return deck;
      if (hasHtml(deck)) navigate?.(`slides/${deck.id}`);
      const emit = caller.tool?.options?.emitSurface;
      if (!emit) return outline(deck);
      try { return { ...outline(deck), surfaceId: await emitDeck(emit, deck) }; }
      catch { return { ...outline(deck), notice: 'The deck was saved in Office → Slides. The chat preview could not be displayed.' }; }
    } }));
  registry.register(command({ id: 'deck.add_slide', description: 'Add a typed slide at the end or after afterSlideId.',
    input: deckAddSlide, output: editReply, risk: 'local-reversible', apply: (data, caller) => {
      authorizeSlide(assets, caller, data.slide);
      return editResult(store.edit({ type: 'add_slide', ...data }), caller);
    } }));
  registry.register(command({ id: 'deck.update_slide', description: 'Patch a slide by stable ID and current deck revision.',
    input: deckUpdateSlide, output: editReply, risk: 'local-reversible', apply: (data, caller) =>
      editResult(store.edit({ type: 'update_slide', ...data }, (next, previous) => {
        const slide = next.slides.find(({ id }) => id === data.slideId)!;
        authorizeSlide(assets, caller, slide.content, previous.slides.find(({ id }) => id === slide.id)?.content);
      }), caller) }));
  registry.register(command({ id: 'deck.apply_theme', description: 'Apply a theme across a deck.',
    input: deckApplyTheme, output: editReply, risk: 'local-reversible',
    apply: (data, caller) => editResult(store.edit({ type: 'apply_theme', ...data }), caller) }));
  registry.register(command({ id: 'deck.undo', description: 'Undo the last saved edit to a deck by current revision.',
    input: deckUndo, output: editReply, risk: 'local-reversible',
    apply: (data, caller) => editResult(store.edit({ type: 'undo', ...data }), caller) }));
  registry.register(command({ id: 'deck.rename', description: 'Rename the deck.',
    input: deckRename, output: fullDeck, uiOnly: true, risk: 'local-reversible',
    apply: (data) => store.edit({ type: 'rename', ...data }) }));
  registry.register(command({ id: 'deck.move_slide', description: 'Move a slide up or down.',
    input: deckMoveSlide, output: fullDeck, uiOnly: true, risk: 'local-reversible',
    apply: (data) => store.edit({ type: 'move_slide', ...data }) }));
  registry.register(command({ id: 'deck.remove_slide', description: 'Remove a slide from the deck.',
    input: deckRemoveSlide, output: fullDeck, uiOnly: true, risk: 'local-reversible',
    apply: (data) => store.edit({ type: 'remove_slide', ...data }) }));
}
