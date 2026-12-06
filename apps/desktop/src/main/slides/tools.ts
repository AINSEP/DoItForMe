import { workspaceFileGrants } from '../workspace-files.ts';
import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import type { SurfaceEmitter } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { emptyInput, registerNativeAction } from '../commands/actions.ts';
import {
  chartSource, chatDeckComponentId, deckAddSlide, deckApplyTheme, deckCreate, deckExport, deckExportMime, deckExportName, deckGet, deckSaved, deckRename, deckMoveSlide,
  deckRemoveSlide, deckUndo, deckUpdateSlide, deckTheme, libraryAsset, slideContent, slideLayout,
  type SlideContent, type SlideDeck,
} from '../../contracts/slides.ts';
import type { SlideAssets } from './assets.ts';
import type { DeckStore } from './store.ts';
import { updateRunWorkspace } from '../desktop-agent-turn-policy.ts';
import type { DesktopLibrary } from '../library-wiring.ts';
import { officeExportFile, saveOfficeExports } from '../library/office-exports.ts';

export const deckGuidance = 'For presentations use deck.create (supply an array of slides to create an outline in one call). ' +
  'For existing decks use deck.list by title, or use the open record ID on the Slides page. Read slide IDs and revision with deck.get, ' +
  'then use deck.rename to rename the deck itself, deck.move_slide to reorder existing slides one position at a time, or deck.remove_slide to remove a slide by ID. Keep the existing deck and slides when revising its order. Use the revision returned by each edit for the next one. Use deck.add_slide, deck.update_slide, deck.apply_theme or deck.undo for other edits. Read a specific slide with deck.get and its slideId. ' +
  'To use a chart or image, use a Library reference shared with this chat. For charts, the range has a label column followed by numeric values. ' +
  'Add slides in order so the preview fills in progressively, apply one theme with deck.apply_theme, and finish with a two-line summary of the storyline. ' +
  'Use deck.open with a deck ID to open it in Slides. deck.get, deck.save and deck.export default to that deck after it opens. When asked to save a deck, use deck.save to confirm its persisted revision. ' +
  'Use deck.export for PDF or PPTX, and include its returned path as a Markdown link. Use invoke with these command IDs.';

type Ports = { store: DeckStore; assets: SlideAssets; library: Pick<DesktopLibrary, 'library' | 'files'>; navigate: (page: string) => void };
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
  assets.authorize(chatId, asset.reference, asset.kind, workspaceFileGrants(caller.chatScope));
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

const summarySchema = deckUndo.extend({ title: z.string(), theme: deckTheme, slideCount: z.number().int() });
const slideSchema = z.strictObject({ id: z.uuid(), content: slideContent });
const outlineSchema = deckUndo.extend({
  title: z.string(), theme: deckTheme, canUndo: z.boolean(),
  slides: z.array(z.strictObject({ id: z.uuid(), title: z.string(), layout: slideLayout })),
});
const fullDeck = outlineSchema.extend({ slides: z.array(slideSchema) });
const editReply = z.union([fullDeck, outlineSchema]);
const editResult = (deck: SlideDeck, caller: CommandCaller) => caller.actor === 'user' ? deck : outline(deck);

function savedDeck(store: DeckStore, input: z.infer<typeof deckSaved>, caller: CommandCaller) {
  const workspace = caller.chatScope?.workspace;
  const id = input.id ?? (workspace?.page === 'slides' ? workspace.recordId : undefined);
  if (!id) throw new Error('Open a deck or find its ID with deck.list.');
  const deck = store.get({ id });
  if (input.revision !== undefined && input.revision !== deck.revision) {
    throw new Error('The deck changed. Use its latest saved revision and retry.');
  }
  return deck;
}

function registerDeckFiles({ registry, store, library, navigate }: Ports & { registry: DesktopRegistry }) {
  registry.register(command({ id: 'deck.open', description: 'Open a specific slide deck by ID in Office → Slides. Find its ID with deck.list.',
    input: z.union([deckGet, z.strictObject({ deckId: z.uuid() })]), inputSchema: z.toJSONSchema(deckGet),
    output: z.union([fullDeck, outlineSchema.extend({ route: z.string() })]), risk: 'read',
    apply: (input, caller) => {
      // Models often name the deck ID deckId; accept it so the open does not fail on the first try.
      const id = 'id' in input ? input.id : input.deckId;
      const deck = store.get({ id });
      if (caller.actor === 'user') return deck;
      const page = `slides/${id}`;
      if (caller.chatScope) {
        caller.chatScope.openPage?.(page);
        updateRunWorkspace(caller.chatScope, { page: 'slides', recordId: id });
      } else navigate(page);
      return { ...outline(deck), route: `#/${page}` };
    } }));
  registry.register(command({ id: 'deck.save', description: 'Confirm the saved revision of a slide deck. Deck commands persist edits immediately. Defaults to the active deck.',
    input: deckSaved, output: deckUndo.extend({ title: z.string(), saved: z.literal(true) }), risk: 'read',
    apply: (input, caller) => {
      const { id, title, revision } = savedDeck(store, input, caller);
      return { id, title, revision, saved: true as const };
    } }));
  registry.register(command({ id: 'deck.export', description: 'Export a saved slide deck to Library as PDF or PPTX. Defaults to the active deck. Include the returned path as a Markdown link.',
    input: deckExport, output: z.union([fullDeck, officeExportFile.extend({ revision: z.number().int().positive() })]),
    risk: 'local-reversible', apply: async (input, caller) => {
      const deck = savedDeck(store, input, caller);
      // The download button renders the validated snapshot locally.
      if (caller.actor === 'user') return deck;
      const { renderDeck, libraryChatId } = caller.chatScope ?? {};
      if (!renderDeck || !caller.signal) throw new Error('Slide export requires an open Do It For Me chat.');
      const { format } = input;
      const bytes = await renderDeck({ type: 'exportDeck', deck, format }, caller.signal);
      const [file] = await saveOfficeExports(library, [{ name: deckExportName(deck.title, format), mime: deckExportMime[format], bytes }],
        { chatId: libraryChatId, signal: caller.signal });
      return { ...file!, revision: deck.revision };
    } }));
}

function registerDeckReads({ registry, store, assets }: Ports & { registry: DesktopRegistry }) {
  registry.register(command({ id: 'deck.list', description: 'Find Office slide decks by title.',
    input: z.strictObject({ query: z.string().max(120).optional(), search: z.string().max(120).optional().describe('Same as query.'),
      offset: z.number().int().nonnegative().optional() }),
    output: z.union([z.array(summarySchema), z.strictObject({ decks: z.array(summarySchema), nextOffset: z.number().nullable() })]),
    risk: 'read', apply: ({ query: text, search, offset = 0 }, caller) => {
      const query = text ?? search ?? '';
      const decks = store.list();
      if (caller.actor === 'user') return decks;
      const matches = decks.filter(({ title }) => title.toLowerCase().includes(query.trim().toLowerCase()));
      return { decks: matches.slice(offset, offset + 25), nextOffset: matches.length > offset + 25 ? offset + 25 : null };
    } }));
  registry.register(command({ id: 'deck.get', description: 'Read an outline or one slide by slideId. Defaults to the active deck.',
    input: deckGet.partial().extend({ slideId: z.uuid().optional() }),
    output: z.union([fullDeck, outlineSchema, deckUndo.extend({ slide: slideSchema })]),
    risk: 'read', apply: ({ id, slideId }, caller) => {
      const deck = savedDeck(store, { id }, caller);
      if (caller.actor === 'user') return deck;
      if (!slideId) return outline(deck);
      const slide = deck.slides.find((item) => item.id === slideId);
      if (!slide) throw new Error('This slide is unavailable.');
      return { id: deck.id, revision: deck.revision, slide };
    } }));
  registry.register(command({ id: 'deck.chart', description: 'Read a chart range from a Library spreadsheet.',
    input: z.strictObject({ source: chartSource }), uiOnly: true, risk: 'read',
    output: z.strictObject({ series: z.string(), points: z.array(z.strictObject({ label: z.string(), value: z.number() })) }),
    apply: ({ source }) => assets.chart(source) }));
  registerNativeAction(registry, { id: 'deck.image', description: 'Read a slide image from Library.',
    input: emptyInput.extend({ reference: libraryAsset }), risk: 'read', apply: ({ reference }) => assets.image(reference) });
}

export function registerDeckCommands({ registry, store, assets, ...ports }: Ports & { registry: DesktopRegistry }) {
  registerDeckReads({ ...ports, registry, store, assets });
  registerDeckFiles({ ...ports, registry, store, assets });
  registry.register(command({ id: 'deck.create', description: 'Create a saved deck and place a live preview in the current chat.',
    input: deckCreate, output: z.union([fullDeck, outlineSchema.extend({ surfaceId: z.uuid().optional(), notice: z.string().optional() })]),
    risk: 'local-reversible', guidanceCapabilities: ['slide-design'], apply: async (data, caller) => {
      for (const content of data.slides ?? []) authorizeSlide(assets, caller, content);
      const deck = store.create(data);
      if (caller.actor === 'user') return deck;
      const emit = caller.tool?.options?.emitSurface;
      if (!emit) return outline(deck);
      try { return { ...outline(deck), surfaceId: await emitDeck(emit, deck) }; }
      catch { return { ...outline(deck), notice: 'The deck was saved in Office → Slides. The chat preview could not be displayed.' }; }
    } }));
  registry.register(command({ id: 'deck.add_slide', description: 'Add a typed slide at the end or after afterSlideId.',
    input: deckAddSlide, output: editReply, risk: 'local-reversible', guidanceCapabilities: ['slide-design'], apply: (data, caller) => {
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
  registry.register(command({ id: 'deck.rename', description: 'Rename the deck by ID and current revision without changing its slides.',
    input: deckRename, output: editReply, risk: 'local-reversible',
    apply: (data, caller) => editResult(store.edit({ type: 'rename', ...data }), caller) }));
  registry.register(command({ id: 'deck.move_slide', description: 'Reorder a slide by moving its stable slideId up or down one position. Use the deck ID and current revision.',
    input: deckMoveSlide, output: editReply, risk: 'local-reversible',
    apply: (data, caller) => editResult(store.edit({ type: 'move_slide', ...data }), caller) }));
  registry.register(command({ id: 'deck.remove_slide', description: 'Remove a slide using its stable slideId, the deck ID and current revision. Other slides keep their IDs.',
    input: deckRemoveSlide, output: editReply, risk: 'local-reversible',
    apply: (data, caller) => editResult(store.edit({ type: 'remove_slide', ...data }), caller) }));
}
