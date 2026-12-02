import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import { ToolInputError, type SurfaceEmitter, type ToolRegistration } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import {
  chatDeckComponentId, deckAddSlide, deckApplyTheme, deckCreate, deckGet, deckUndo, deckUpdateSlide,
  type SlideContent, type SlideDeck,
} from '../../contracts/slides.ts';
import type { SlideAssets } from './assets.ts';
import type { DeckStore } from './store.ts';

export const deckGuidance = 'For presentations use deck.create (supply an array of slides to create an outline in one call). ' +
  'For existing decks use deck.list by title, or use the open record ID on the Slides page. Read slide IDs and revision with deck.get, ' +
  'then use deck.add_slide, deck.update_slide, deck.apply_theme or deck.undo. Read a specific slide with deck.get and its slideId. ' +
  'To use a chart or image, use a Library reference shared with this chat. For charts, the range has a label column followed by numeric values. ' +
  'Use execute_delegated_tool with these exact IDs if needed.';

type Ports = { store: DeckStore; assets: SlideAssets; chatForRun: (runId: string) => string | undefined };
const catalogId = createLabCatalog({}).catalogId;

function deckTool<S extends z.ZodType>({ chatForRun, id, description, schema, readOnly = false, run }: {
  chatForRun: Ports['chatForRun']; id: string; description: string; schema: S; readOnly?: boolean;
  run: (data: z.output<S>, chatId: string, emit?: SurfaceEmitter) => unknown;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: z.toJSONSchema(schema, { target: 'draft-7', io: 'input' }) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run: context, signal }, options) => {
      const chatId = chatForRun(context.id);
      if (!chatId) throw new ToolInputError({ message: 'Deck commands require an active chat.' });
      const parsed = schema.safeParse(input);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new ToolInputError({ message: `Invalid deck input at ${issue?.path.join('.') || 'input'}. ${issue?.message}` });
      }
      signal.throwIfAborted();
      try { return await run(parsed.data, chatId, options?.emitSurface); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'Deck command failed.' }); }
    },
  };
}

function linkedAsset(slide: SlideContent) {
  if (slide.layout === 'image' && slide.image) return { reference: slide.image.reference, kind: 'image' as const };
  if (slide.layout === 'chart' && slide.source) return { reference: slide.source.reference, kind: 'chart' as const };
}

function authorizeSlide(assets: SlideAssets, chatId: string, content: SlideContent, previous?: SlideContent) {
  const asset = linkedAsset(content);
  if (!asset) return;
  const before = previous && linkedAsset(previous);
  if (before?.reference === asset.reference && before.kind === asset.kind) return;
  assets.authorize(chatId, asset.reference, asset.kind);
}

function outline({ id, title, theme, revision, canUndo, slides }: SlideDeck) {
  return { id, title, theme, revision, canUndo, slides: slides.map(({ id, content }) => ({
    id, title: content.title, layout: content.layout,
  })) };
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

async function createFromChat(ports: Ports, data: z.infer<typeof deckCreate>, chatId: string, emit?: SurfaceEmitter) {
  for (const content of data.slides ?? []) authorizeSlide(ports.assets, chatId, content);
  const deck = ports.store.create(data);
  if (!emit) return outline(deck);
  // A failed chat projection must not invalidate a deck that was already saved.
  try { return { ...outline(deck), surfaceId: await emitDeck(emit, deck) }; }
  catch { return { ...outline(deck), notice: 'The deck was saved in Office → Slides. The chat preview could not be displayed.' }; }
}

function readDeck(store: DeckStore, id: string, slideId?: string) {
  const deck = store.get({ id });
  if (!slideId) return outline(deck);
  const slide = deck.slides.find((item) => item.id === slideId);
  if (!slide) throw new Error('This slide is unavailable.');
  return { id, revision: deck.revision, slide };
}

export function buildDeckTools(ports: Ports): ToolRegistration[] {
  const { store, assets, chatForRun } = ports;
  return [
    deckTool({ chatForRun, id: 'deck.list', description: 'Find Office slide decks by title.', readOnly: true,
      schema: z.strictObject({ query: z.string().max(120).optional(), offset: z.number().int().nonnegative().optional() }),
      run: ({ query = '', offset = 0 }) => {
        const matches = store.list().filter(({ title }) => title.toLowerCase().includes(query.trim().toLowerCase()));
        return { decks: matches.slice(offset, offset + 25), nextOffset: matches.length > offset + 25 ? offset + 25 : null };
      } }),
    deckTool({ chatForRun, id: 'deck.get', description: 'Read a deck outline with stable slide IDs and its revision, or read the full content and notes of one slide by slideId.',
      schema: deckGet.extend({ slideId: z.uuid().optional() }), readOnly: true, run: ({ id, slideId }) => readDeck(store, id, slideId) }),
    deckTool({ chatForRun, id: 'deck.create', description: 'Create a saved deck, optionally with a theme and a batch of typed slides. Places its live preview in the current chat.',
      schema: deckCreate, run: (data, chatId, emit) => createFromChat(ports, data, chatId, emit) }),
    deckTool({ chatForRun, id: 'deck.add_slide', description: 'Add a typed slide at the end or after afterSlideId. Supply the current deck revision.',
      schema: deckAddSlide, run: (data, chatId) => {
        authorizeSlide(assets, chatId, data.slide);
        return outline(store.edit({ type: 'add_slide', ...data }));
      } }),
    deckTool({ chatForRun, id: 'deck.update_slide', description: 'Patch fields of a slide by its stable ID and the current deck revision. Changing the layout keeps title and notes and initializes layout fields.',
      schema: deckUpdateSlide, run: (data, chatId) => outline(store.edit({ type: 'update_slide', ...data }, (next, previous) => {
        const slide = next.slides.find(({ id }) => id === data.slideId)!;
        authorizeSlide(assets, chatId, slide.content, previous.slides.find(({ id }) => id === slide.id)?.content);
      })) }),
    deckTool({ chatForRun, id: 'deck.apply_theme', description: 'Apply a theme across a deck by current revision.',
      schema: deckApplyTheme, run: (data) => outline(store.edit({ type: 'apply_theme', ...data })) }),
    deckTool({ chatForRun, id: 'deck.undo', description: 'Undo the last saved edit to a deck by current revision.',
      schema: deckUndo, run: (data) => outline(store.edit({ type: 'undo', ...data })) }),
  ];
}
