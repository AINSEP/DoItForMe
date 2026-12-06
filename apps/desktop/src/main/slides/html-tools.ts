import type { DatabaseSync } from 'node:sqlite';
import type { Risk } from '@difm/commands';
import { z } from 'zod';
import { libraryRefs } from '../../contracts/slide-html.ts';
import { deckCapture, deckMarkupSave, deckRenderExport, deckStylePatch, slideHtml, type SlideDeck } from '../../contracts/slides.ts';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { sanitizeScreenHtml } from '../design/html.ts';
import { imageContent } from '../design/images.ts';
import type { DesktopLibrary } from '../library-wiring.ts';
import type { SlideAssets } from './assets.ts';
import { deckDocument, deckRender, exportDeck, type ImageCache } from './html.ts';
import { captureSlides, type OpenPage } from './render.ts';
import type { DeckStore } from './store.ts';

export type HtmlSlidePorts = {
  registry: DesktopRegistry; store: DeckStore; assets: SlideAssets; images: ImageCache; openPage: OpenPage; library: DesktopLibrary; db: DatabaseSync;
};

type Spec<I extends z.ZodType> = { id: string; description: string; input: I; risk: Risk; uiOnly?: boolean; apply: (input: z.output<I>, caller: CommandCaller) => unknown };
function register<I extends z.ZodType>(registry: DesktopRegistry, spec: Spec<I>) {
  registry.register(command({ ...spec, output: z.unknown(), outputSchema: { type: 'object' } }));
}

const deckId = z.uuid();
const slideFields = {
  title: z.string().max(120).describe('Short slide title, used in thumbnails, the outline and {{title}}.'),
  notes: z.string().max(6000).optional().describe('Speaker notes shown in the presenter view.'),
  section: z.string().max(40).optional().describe('Section name; header nav items with a matching data-section get data-current="true".'),
  footnote: z.string().max(300).optional().describe('Source line, shown where the footer uses {{source}}.'),
  chrome: z.boolean().optional().describe('Draw the deck header and footer on this slide (default true).'),
};
const inputs = {
  add: z.strictObject({ deckId, html: slideHtml.min(1), ...slideFields, position: z.number().int().min(1).optional().describe('1-based position; default is the end.') }),
  update: z.strictObject({ deckId, slideId: z.uuid(), html: slideHtml.min(1).optional(), ...slideFields, title: slideFields.title.optional() }),
  style: z.strictObject({ deckId, style: deckStylePatch }),
  capture: z.strictObject({ deckId, slideId: z.uuid().optional(), position: z.number().int().min(1).optional(), markup: z.boolean().optional() }),
  arrange: z.strictObject({ deckId, slideId: z.uuid(), action: z.enum(['move', 'duplicate', 'remove']), position: z.number().int().min(1).optional() }),
  export: z.strictObject({ deckId, format: z.enum(['pdf', 'pptx']) }),
};

function authorizeHtml(assets: SlideAssets, caller: CommandCaller, html: string) {
  if (caller.actor === 'user') return;
  const chatId = caller.chatScope?.libraryChatId;
  for (const ref of libraryRefs(html)) {
    if (!chatId) throw new Error('Library images need an active chat.');
    assets.authorize(chatId, ref, 'image', caller.chatScope?.approvedFileIds);
  }
}

function slideIndex(deck: SlideDeck, { slideId, position }: { slideId?: string; position?: number }) {
  const index = slideId ? deck.slides.findIndex(({ id }) => id === slideId) : (position ?? 1) - 1;
  if (index < 0 || index >= deck.slides.length) throw new Error('This slide is not in the deck.');
  return index;
}

const reply = (deck: SlideDeck, slideId: string, warnings: string[] = []) => ({
  deckId: deck.id, revision: deck.revision, slideId, position: deck.slides.findIndex(({ id }) => id === slideId) + 1,
  slideCount: deck.slides.length, warnings, next: 'Look at it with slides.capture and fix anything that is off.',
});

function registerSlideWrites({ registry, store, assets }: HtmlSlidePorts) {
  register(registry, { id: 'slides.html.add', description: 'Add one designed slide: a static HTML/Tailwind fragment for a 960×540 page. The deck header and footer are added around it. Call once per slide so slides appear progressively.',
    input: inputs.add, risk: 'local-reversible', apply: ({ deckId: id, html: raw, title, notes = '', section = '', footnote = '', chrome = true, position }, caller) => {
      const { html, warnings } = sanitizeScreenHtml(raw);
      authorizeHtml(assets, caller, html);
      const deck = store.get({ id });
      const slide = { layout: 'html' as const, title, notes, html, section, footnote, chrome };
      const updated = store.edit({ type: 'add_slide', id, revision: deck.revision, slide, ...(position ? { index: position - 1 } : {}) });
      const added = updated.slides.find(({ id: slideId }) => !deck.slides.some((old) => old.id === slideId))!;
      return reply(updated, added.id, warnings);
    } });
  register(registry, { id: 'slides.html.update', description: 'Replace an HTML slide\'s markup, title, notes, section, source line or header/footer visibility.',
    input: inputs.update, risk: 'local-reversible', apply: ({ deckId: id, slideId, html: raw, ...patch }, caller) => {
      const cleaned = raw === undefined ? undefined : sanitizeScreenHtml(raw);
      if (cleaned) authorizeHtml(assets, caller, cleaned.html);
      const deck = store.get({ id });
      const defined = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
      const updated = store.edit({ type: 'update_slide', id, revision: deck.revision, slideId,
        patch: { layout: 'html', ...defined, ...(cleaned ? { html: cleaned.html } : {}) } });
      return reply(updated, slideId, cleaned?.warnings);
    } });
  register(registry, { id: 'slides.style.set', description: 'Change the deck style guide (colors, fonts, radius, tone) and the header/footer HTML drawn on every HTML slide. Every slide is restyled.',
    input: inputs.style, risk: 'local-reversible', apply: ({ deckId: id, style }, caller) => {
      for (const html of [style.header, style.footer]) if (html) authorizeHtml(assets, caller, html);
      const deck = store.get({ id });
      const updated = store.edit({ type: 'set_style', id, revision: deck.revision, style });
      return { deckId: id, revision: updated.revision, style: updated.style };
    } });
  register(registry, { id: 'slides.slide.arrange', description: 'Move a slide to a 1-based position, duplicate it (the copy follows it) or remove it.',
    input: inputs.arrange, risk: 'local-reversible', apply: ({ deckId: id, slideId, action, position }) => {
      const deck = store.get({ id });
      const target = { id, revision: deck.revision, slideId };
      if (action === 'remove') return { ...reply(store.edit({ type: 'remove_slide', ...target }), slideId), removed: true };
      if (action === 'duplicate') {
        const updated = store.edit({ type: 'duplicate_slide', ...target });
        return reply(updated, updated.slides[slideIndex(updated, { slideId }) + 1]!.id);
      }
      if (!position) throw new Error('Give the position to move the slide to.');
      return reply(store.edit({ type: 'move_to', ...target, index: position - 1 }), slideId);
    } });
}

function openMarkups(db: DatabaseSync) {
  db.exec('CREATE TABLE IF NOT EXISTS office_slide_markups (slide_id TEXT PRIMARY KEY, data TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL) STRICT');
  const save = db.prepare('INSERT OR REPLACE INTO office_slide_markups (slide_id, data, note, created) VALUES (?, ?, ?, ?)');
  const read = db.prepare('SELECT data, note FROM office_slide_markups WHERE slide_id = ?');
  return {
    save: (slideId: string, data: string, note: string) => { save.run(slideId, data, note, Date.now()); },
    read: (slideId: string) => read.get(slideId) as { data: string; note: string } | undefined,
  };
}

async function renderSlide({ store, images, openPage }: HtmlSlidePorts, id: string, target: { slideId?: string; position?: number }) {
  const deck = store.get({ id });
  const index = slideIndex(deck, target);
  const slide = deck.slides[index]!;
  const { html } = deckDocument(deck, await deckRender(deck, images), [slide.content]);
  const [shot] = await captureSlides(openPage, html, 1);
  return { deck, slide, index, dataUrl: `data:image/png;base64,${Buffer.from(shot!).toString('base64')}` };
}

function registerRenders(ports: HtmlSlidePorts) {
  const { registry, store, images, openPage, library } = ports;
  const markups = openMarkups(ports.db);
  register(registry, { id: 'slides.capture', description: 'Render a slide as an image you can see (by slideId or 1-based position), to review your work. With markup true, returns the owner\'s marked-up image and notes for that slide.',
    input: inputs.capture, risk: 'read', apply: async ({ deckId: id, markup, ...target }) => {
      if (markup) {
        const slideId = target.slideId ?? store.get({ id }).slides[slideIndex(store.get({ id }), target)]!.id;
        const found = markups.read(slideId);
        if (!found) throw new Error('The owner has not marked up this slide yet.');
        return { content: [imageContent(found.data, 'Owner markup'), { type: 'text', text: `Owner notes: ${found.note.trim() || '(none; follow the marks in the image)'}` }] };
      }
      const { slide, index, deck, dataUrl } = await renderSlide(ports, id, target);
      return { content: [imageContent(dataUrl, slide.content.title || `Slide ${index + 1}`),
        { type: 'text', text: `Slide ${index + 1} of ${deck.slides.length} (slideId ${slide.id}), 960×540, deck revision ${deck.revision}.` }] };
    } });
  register(registry, { id: 'slides.capture.image', description: 'Render a slide to a PNG data URL for the markup canvas.', input: deckCapture, risk: 'read', uiOnly: true,
    apply: async ({ id, slideId }) => ({ dataUrl: (await renderSlide(ports, id, { slideId })).dataUrl, width: 960, height: 540 }) });
  register(registry, { id: 'slides.markup.save', description: 'Store the owner\'s marked-up slide image and notes for the assistant.', input: deckMarkupSave, risk: 'local-reversible', uiOnly: true,
    apply: ({ id, slideId, dataUrl, note }) => { slideIndex(store.get({ id }), { slideId }); markups.save(slideId, dataUrl, note); return { saved: true }; } });
  const runExport = async (id: string, format: 'pdf' | 'pptx', caller: CommandCaller) => {
    const deck = store.get({ id });
    if (!deck.slides.length) throw new Error('The deck has no slides yet.');
    const { name, libraryId, bytes } = await exportDeck({ deck, render: await deckRender(deck, images), openPage, format, library });
    return { name, libraryId, ...(caller.actor === 'user' ? { base64: Buffer.from(bytes).toString('base64') } : {}) };
  };
  register(registry, { id: 'slides.export', description: 'Export an HTML deck as a vector PDF (one 960×540 page per slide, selectable text) or a PPTX (slide images with speaker notes). Saves it in Library.',
    input: z.union([inputs.export, deckRenderExport]), risk: 'local-reversible',
    apply: (input, caller) => runExport('deckId' in input ? input.deckId : input.id, input.format, caller) });
}

export function registerHtmlSlideCommands(ports: HtmlSlidePorts) {
  registerSlideWrites(ports);
  registerRenders(ports);
}
