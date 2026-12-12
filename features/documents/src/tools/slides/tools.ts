import { CommandRefusal } from '@difm/commands';
import { workspaceFileGrants } from '../pdf/access.js';
import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import type { SurfaceEmitter } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { command, type CommandCaller, type DesktopRegistry } from '../command.js';
import { emptyInput, nativeOutput } from '../command.js';
import {
  chartSource, chatDeckComponentId, deckAddSlide, deckAddress, deckApplyTheme, deckCreate, deckExport, deckExportMime, deckExportName, deckGet, deckSaved, deckRename, deckMoveSlide,
  deckRemoveSlide, deckUndo, deckUpdateSlide, deckTheme, deckStyle, deckSetStyle, deckMoveTo, deckDuplicateSlide, deckPresent,
  isHtmlDeck, libraryAsset, slideContent, slideLayout, type DeckStyle, type SlideContent, type SlideDeck,
} from '@difm/contracts';
import { libraryRefs } from '@difm/contracts';
import type { SlideAssets } from '../../core/slide-ports.js';
import type { DeckStore } from '../../core/deck-store.js';
import type { WorkspaceContext } from '@difm/contracts';
import type { DocumentFailure, FileExporter } from '../../core/library-ports.js';
import { officeExportFile } from '@difm/contracts';
import { designedDeckGuidance } from './guidance.js';
import type { SlideDocuments } from '../../core/slide-ports.js';
import type { SlideRenderer } from '../../core/slide-ports.js';

export const deckGuidance = designedDeckGuidance + ' For structured outline decks, use deck.create with title, bullets, two-column, chart or image slides. ' +
  'For existing decks use deck.list by title, or use the open record ID on the Slides page. Read slide IDs and revision with deck.get, ' +
  'then use deck.rename to rename the deck itself, deck.move_slide to reorder existing slides one position at a time, or deck.remove_slide to remove a slide by ID. Keep the existing deck and slides when revising its order. Use the revision returned by each edit for the next one. Use deck.add_slide, deck.update_slide, deck.apply_theme or deck.undo for other edits. Read a specific slide with deck.get and its slideId. ' +
  'To use a chart or image, use a Library reference shared with this chat. For charts, the range has a label column followed by numeric values. ' +
  'Add slides in order so the preview fills in progressively. Use deck.apply_theme for structured decks and finish with a short summary of the storyline. ' +
  'Use deck.open only on request. For export, stay on the current page and pass the saved id and latest revision directly to deck.export. Use deck.present only for presenter or audience view. deck.get, deck.save and deck.export default to the open deck. When asked to save a deck, use deck.save to confirm its persisted revision. ' +
  'Use deck.export for a full-deck PDF or PPTX, or for a single-slide PNG with slideId, and include its returned path as a Markdown link. ';

type Ports = { store: DeckStore; assets: SlideAssets; documents: SlideDocuments;
  exportFile: FileExporter; renderer: SlideRenderer; navigate: (page: string) => void; report?: DocumentFailure;
  setWorkspace: (caller: CommandCaller, workspace: WorkspaceContext) => void; };
const catalogId = createLabCatalog({}).catalogId;

function linkedAsset(slide: SlideContent) {
  if (slide.layout === 'image' && slide.image) return { reference: slide.image.reference, kind: 'image' as const };
  if (slide.layout === 'chart' && slide.source) return { reference: slide.source.reference, kind: 'chart' as const };
}

function authorizeRefs(assets: SlideAssets, caller: CommandCaller, refs: Iterable<string>, kind: 'image' | 'chart', before?: Set<string>) {
  if (caller.actor === 'user') return;
  const chatId = caller.chatScope?.libraryChatId;
  if (!chatId) throw new CommandRefusal('INPUT', 'Deck commands require an active chat.');
  for (const reference of refs) {
    if (!before?.has(reference)) assets.authorize(chatId, reference, kind, workspaceFileGrants(caller.chatScope));
  }
}

function authorizeStyle(assets: SlideAssets, caller: CommandCaller, style?: DeckStyle, previous?: DeckStyle) {
  if (style) authorizeRefs(assets, caller, libraryRefs(style.header + ' ' + style.footer), 'image',
    previous && libraryRefs(previous.header + ' ' + previous.footer));
}

function authorizeSlide(assets: SlideAssets, caller: CommandCaller, content: SlideContent, previous?: SlideContent) {
  if (content.layout === 'html') {
    authorizeRefs(assets, caller, libraryRefs(content.html), 'image', previous?.layout === 'html' ? libraryRefs(previous.html) : undefined);
    return;
  }
  const asset = linkedAsset(content);
  if (!asset) return;
  const before = previous && linkedAsset(previous);
  if (before?.reference === asset.reference && before.kind === asset.kind) return;
  authorizeRefs(assets, caller, [asset.reference], asset.kind);
}

function outline(deck: SlideDeck) {
  const { id, slug, title, theme, revision, canUndo, slides } = deck;
  return { id, ...(slug && { slug }), title, theme, revision, canUndo, designed: isHtmlDeck(deck), slides: slides.map(({ id, content }) => ({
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

const summarySchema = deckUndo.extend({ slug: z.string().optional(), title: z.string(), theme: deckTheme, slideCount: z.number().int() });
const slideSchema = z.strictObject({ id: z.uuid(), content: slideContent });
const outlineSchema = deckUndo.extend({
  slug: z.string().optional(), title: z.string(), theme: deckTheme, canUndo: z.boolean(), designed: z.boolean(),
  slides: z.array(z.strictObject({ id: z.uuid(), title: z.string(), layout: slideLayout })),
});
const fullDeck = outlineSchema.omit({ designed: true }).extend({ slides: z.array(slideSchema), style: deckStyle.optional() });
const editReply = z.union([fullDeck, outlineSchema]);
const editResult = (deck: SlideDeck, caller: CommandCaller) => caller.actor === 'user' ? deck : outline(deck);

function savedDeck(store: DeckStore, input: z.infer<typeof deckSaved>, caller: CommandCaller) {
  const workspace = caller.chatScope?.workspace;
  const id = input.id ?? (workspace?.page === 'slides' ? workspace.recordId ?? workspace.recordSlug : undefined);
  if (!id) throw new CommandRefusal('INPUT', 'Open a deck or find its ID with deck.list.');
  const deck = store.get({ id });
  if (input.revision !== undefined && input.revision !== deck.revision) {
    throw new CommandRefusal('INPUT', 'The deck changed. Use its latest saved revision and retry.');
  }
  return deck;
}

function registerDeckNavigation({ registry, store, navigate, setWorkspace }: Ports & { registry: DesktopRegistry }) {
  const open = (page: string, id: string, caller: CommandCaller) => {
    if (caller.chatScope?.openPage) {
      caller.chatScope.openPage(page);
      setWorkspace(caller, { page: 'slides', recordId: id, recordSlug: store.get({ id }).slug });
    } else navigate(page);
  };
  registry.register(command({ id: 'deck.open', description: 'Open a slide deck in Office → Slides by slug, UUID or slides/<slug>. To resolve a title, use deck.list.',
    input: z.union([z.strictObject({ id: z.union([deckAddress, z.string().regex(/^slides\/[a-z0-9-]+$/u)]) }),
      z.strictObject({ deckId: deckAddress })]), inputSchema: z.toJSONSchema(z.strictObject({
      id: z.string().describe('Deck slug, UUID or slides/<slug>'),
    })),
    output: z.union([fullDeck, outlineSchema.extend({ route: z.string() })]), risk: 'read',
    apply: (input, caller) => {
      // Models often name the deck ID deckId; accept it so the open does not fail on the first try.
      const id = 'id' in input ? input.id : input.deckId;
      const deck = store.get({ id: id.replace(/^slides\//u, '') });
      if (caller.actor === 'user') return deck;
      const page = `slides/${deck.slug ?? deck.id}`;
      open(page, deck.id, caller);
      return { ...outline(deck), route: `#/${page}` };
    } }));
  registry.register(command({ id: 'deck.present', description: 'Open the deck at an optional slideId in presenter view (notes, timer and next slide) or audience view (slide only). Defaults to the active deck.',
    input: deckPresent, output: z.strictObject({ route: z.string() }), risk: 'read', apply: (input, caller) => {
      const deck = savedDeck(store, input, caller);
      const slide = input.slideId ? deck.slides.find(({ id }) => id === input.slideId) : deck.slides[0];
      if (!slide) throw new CommandRefusal('INPUT', 'This slide is unavailable.');
      const page = `slides/${deck.slug ?? deck.id}/present/${input.mode ?? 'presenter'}/${slide.id}`;
      if (caller.actor !== 'user') open(page, deck.id, caller);
      return { route: `#/${page}` };
    } }));
  registry.register(command({ id: 'deck.save', description: 'Confirm the saved revision of a slide deck. Deck commands persist edits immediately. Defaults to the active deck.',
    input: deckSaved, output: deckUndo.extend({ title: z.string(), saved: z.literal(true) }), risk: 'read',
    apply: (input, caller) => {
      const { id, title, revision } = savedDeck(store, input, caller);
      return { id, title, revision, saved: true as const };
    } }));
}

function registerDeckExport({ registry, store, exportFile, documents, renderer }: Ports & { registry: DesktopRegistry }) {
  const exportedFile = officeExportFile.extend({ revision: z.number().int().positive() });
  registry.register(command({ id: 'deck.export', description: 'Export PDF or PPTX for the whole deck, or PNG for one slide (give slideId, otherwise uses the first). Pass id and revision to export directly from chat without opening Slides. Return the Library path as a Markdown link. Defaults to the active deck.',
    input: deckExport, output: z.union([fullDeck, z.strictObject({ name: z.string(), bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array) }),
      exportedFile]), outputSchema: z.toJSONSchema(exportedFile),
    risk: 'local-reversible', apply: async (input, caller) => {
      const deck = savedDeck(store, input, caller);
      const { format, slideId } = input;
      const index = exportIndex(deck, input);
      const name = deckExportName(deck.title, format, index + 1);
      const designed = isHtmlDeck(deck);
      // Preserve the renderer's editable PowerPoint export for decks without authored HTML.
      if (!designed && caller.actor === 'user') return deck;
      const bytes = designed ? await renderer.render(deck, documents, format, index, caller.signal)
        : await renderStructuredDeck(deck, format, slideId, caller);
      if (caller.actor === 'user') return { name, bytes };
      const file = await exportFile({ name, mime: deckExportMime[format], bytes },
        { chatId: caller.chatScope?.libraryChatId, signal: caller.signal });
      return { ...file, revision: deck.revision };
    } }));
}

function exportIndex(deck: SlideDeck, { format, slideId }: z.infer<typeof deckExport>) {
  if (slideId && format !== 'png') throw new CommandRefusal('INPUT', 'Use slideId only when exporting a PNG.');
  const index = slideId ? deck.slides.findIndex((slide) => slide.id === slideId) : 0;
  if (index < 0 || !deck.slides[index]) throw new CommandRefusal('INPUT', 'This slide is unavailable.');
  return index;
}

function renderStructuredDeck(deck: SlideDeck, format: z.infer<typeof deckExport>['format'], slideId: string | undefined, caller: CommandCaller) {
  const render = caller.chatScope?.renderDeck;
  if (!render || !caller.signal) throw new CommandRefusal('INPUT', 'Structured slide export requires an open Do It For Me chat.');
  return render({ type: 'exportDeck', deck, format, slideId }, caller.signal);
}

function registerDeckReads({ registry, store, assets }: Ports & { registry: DesktopRegistry }) {
  registry.register(command({ id: 'deck.list', description: 'Find Office slide decks by title or slug. Returns each deck UUID and slug.',
    input: z.strictObject({ query: z.string().max(120).optional(), search: z.string().max(120).optional().describe('Same as query.'),
      offset: z.number().int().nonnegative().optional() }),
    output: z.union([z.array(summarySchema), z.strictObject({ decks: z.array(summarySchema), nextOffset: z.number().nullable() })]),
    risk: 'read', apply: ({ query: text, search, offset = 0 }, caller) => {
      const query = text ?? search ?? '';
      const decks = store.list();
      if (caller.actor === 'user') return decks;
      const matches = decks.filter(({ title, slug }) => [title, slug].some((name) => name?.toLowerCase().includes(query.trim().toLowerCase())));
      return { decks: matches.slice(offset, offset + 25), nextOffset: matches.length > offset + 25 ? offset + 25 : null };
    } }));
  registry.register(command({ id: 'deck.get', description: 'Read the deck outline and shared HTML style, or one full slide including HTML by slideId. Supply a slug or UUID, or omit it for the active deck.',
    input: deckGet.partial().extend({ slideId: z.uuid().optional() }),
    output: z.union([fullDeck, outlineSchema.extend({ style: deckStyle.optional() }), deckUndo.extend({ slug: z.string().optional(), slide: slideSchema })]),
    risk: 'read', apply: ({ id, slideId }, caller) => {
      const deck = savedDeck(store, { id }, caller);
      if (caller.actor === 'user') return deck;
      if (!slideId) return { ...outline(deck), style: deck.style };
      const slide = deck.slides.find((item) => item.id === slideId);
      if (!slide) throw new CommandRefusal('INPUT', 'This slide is unavailable.');
      return { id: deck.id, ...(deck.slug && { slug: deck.slug }), revision: deck.revision, slide };
    } }));
  registry.register(command({ id: 'deck.chart', description: 'Read a chart range from a Library spreadsheet.',
    input: z.strictObject({ source: chartSource }), uiOnly: true, risk: 'read',
    output: z.strictObject({ series: z.string(), points: z.array(z.strictObject({ label: z.string(), value: z.number() })) }),
    apply: ({ source }) => assets.chart(source) }));
  registry.register(command({ ...nativeOutput, id: 'deck.image', description: 'Read a slide image from Library.',
    input: emptyInput.extend({ reference: libraryAsset }), risk: 'read', apply: ({ reference }) => assets.image(reference, 'thumbnail') }));
}

function registerDeckWrites({ registry, store, assets, report }: Ports & { registry: DesktopRegistry }) {
  registry.register(command({ id: 'deck.create', description: 'Create a saved slide deck with a live chat preview. For designed presentations, pass HTML slides and an optional shared style with colors, fonts, header and footer.',
    input: deckCreate, output: z.union([fullDeck, outlineSchema.extend({ surfaceId: z.uuid().optional(), notice: z.string().optional() })]),
    risk: 'local-reversible', guidanceCapabilities: ['slide-design'], apply: async (data, caller) => {
      const deck = store.create(data, (draft) => {
        for (const { content } of draft.slides) authorizeSlide(assets, caller, content);
        authorizeStyle(assets, caller, draft.style);
      });
      if (caller.actor === 'user') return deck;
      const emit = caller.tool?.options?.emitSurface;
      if (!emit) return outline(deck);
      try { return { ...outline(deck), surfaceId: await emitDeck(emit, deck) }; }
      catch (error) { report?.({ operation: 'deck.create', error }); return { ...outline(deck), notice: 'The deck was saved in Office → Slides. The chat preview could not be displayed.' }; }
    } }));
  registry.register(command({ id: 'deck.add_slide', description: 'Add an HTML or structured slide at the end, at a 1-based position, or after afterSlideId.',
    input: deckAddSlide, output: editReply, risk: 'local-reversible', guidanceCapabilities: ['slide-design'], apply: (data, caller) => {
      authorizeSlide(assets, caller, data.slide);
      return editResult(store.edit({ type: 'add_slide', ...data }), caller);
    } }));
  registry.register(command({ id: 'deck.update_slide', description: 'Patch a slide by stable ID and current deck revision. For HTML slides, patch html, title, notes, section, footnote or chrome.',
    input: deckUpdateSlide, output: editReply, risk: 'local-reversible', guidanceCapabilities: ['slide-design'], apply: (data, caller) =>
      editResult(store.edit({ type: 'update_slide', ...data }, (next, previous) => {
        const slide = next.slides.find(({ id }) => id === data.slideId)!;
        authorizeSlide(assets, caller, slide.content, previous.slides.find(({ id }) => id === slide.id)?.content);
      }), caller) }));
  registry.register(command({ id: 'deck.apply_theme', description: 'Apply a theme to a structured deck. For HTML decks use deck.set_style.',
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

function registerDesignedDeckWrites({ registry, store, assets }: Ports & { registry: DesktopRegistry }) {
  registry.register(command({ id: 'deck.duplicate_slide', description: 'Duplicate a slide immediately after it. Read the new ID from the updated deck outline.',
    input: deckDuplicateSlide, output: editReply, risk: 'local-reversible',
    apply: (data, caller) => editResult(store.edit({ type: 'duplicate_slide', ...data }), caller) }));
  registry.register(command({ id: 'deck.move_to', description: 'Move an existing slide to a 1-based position in the deck without changing its ID.',
    input: deckMoveTo, output: editReply, risk: 'local-reversible',
    apply: (data, caller) => editResult(store.edit({ type: 'move_to', ...data }), caller) }));
  registry.register(command({ id: 'deck.set_style', description: 'Patch the shared HTML deck style, including colors, fonts, spacing and optional header and footer HTML. Use deck.get to read the current style.',
    input: deckSetStyle, output: editReply, risk: 'local-reversible', guidanceCapabilities: ['slide-design'],
    apply: (data, caller) => editResult(store.edit({ type: 'set_style', ...data },
      (next, previous) => authorizeStyle(assets, caller, next.style, previous.style)), caller) }));
}

export function registerDeckCommands(ports: Ports & { registry: DesktopRegistry }) {
  registerDeckReads(ports);
  registerDeckNavigation(ports);
  registerDeckExport(ports);
  registerDeckWrites(ports);
  registerDesignedDeckWrites(ports);
}
