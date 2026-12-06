import { z } from 'zod';
import { stylePatch, styleGuide, defaultStyleGuide } from './design.ts';

export const deckChannels = { request: 'difm:decks:request', changed: 'difm:decks:changed' } as const;
export const chatDeckComponentId = 'DifmSlideDeck';

export const deckTheme = z.enum(['paper', 'midnight', 'fern', 'terracotta']);
export const slideLayout = z.enum(['title', 'bullets', 'image', 'two-column', 'chart', 'html']);
export const libraryAsset = z.templateLiteral(['LIB:', z.uuid()]);
export const deckTitle = z.string().trim().min(1).max(120);
const title = z.string().max(120);
const notes = z.string().max(6000);
const subtitle = z.string().max(280);
const bullets = z.array(z.string().max(160)).max(8);
const image = z.strictObject({ reference: libraryAsset, alt: z.string().max(200) });
const column = z.strictObject({ heading: z.string().max(64), text: z.string().max(720) });
export const chartSource = z.strictObject({
  reference: libraryAsset, worksheet: z.string().max(31),
  range: z.string().trim().toUpperCase().regex(/^[A-Z]{1,3}[1-9]\d{0,4}:[A-Z]{1,3}[1-9]\d{0,4}$/u, 'Enter a range such as A1:B8.'),
  headers: z.boolean(),
});
const common = { title, notes };
/** AI-written HTML/Tailwind for one 960×540 page; the deck style adds the shared header and footer. */
export const slideHtml = z.string().max(200_000);
const htmlFields = {
  html: slideHtml, section: z.string().max(40), footnote: z.string().max(300), chrome: z.boolean(),
};
export const slideContent = z.discriminatedUnion('layout', [
  z.strictObject({ ...common, layout: z.literal('title'), subtitle }),
  z.strictObject({ ...common, layout: z.literal('bullets'), bullets }),
  z.strictObject({ ...common, layout: z.literal('image'), image: image.nullable() }),
  z.strictObject({ ...common, layout: z.literal('two-column'), left: column, right: column }),
  z.strictObject({ ...common, layout: z.literal('chart'), source: chartSource.nullable() }),
  z.strictObject({ ...common, layout: z.literal('html'), ...htmlFields }),
]);
export const slidePatch = z.strictObject({
  layout: slideLayout, title, notes, subtitle, bullets, image: image.nullable(), left: column, right: column,
  source: chartSource.nullable(), html: slideHtml, section: htmlFields.section, footnote: htmlFields.footnote, chrome: htmlFields.chrome,
}).partial();

export type SlideContent = z.infer<typeof slideContent>;
export type SlidePatch = z.infer<typeof slidePatch>;
export type SlideLayout = z.infer<typeof slideLayout>;
export type DeckTheme = z.infer<typeof deckTheme>;
export type ChartSource = z.infer<typeof chartSource>;
export type ChartData = { series: string; points: { label: string; value: number }[] };
export const maxDeckSlides = 60;

export function blankSlide(layout: SlideLayout, title = '', notes = ''): SlideContent {
  switch (layout) {
    case 'title': return { layout, title, notes, subtitle: '' };
    case 'bullets': return { layout, title, notes, bullets: [] };
    case 'image': return { layout, title, notes, image: null };
    case 'two-column': return { layout, title, notes, left: { heading: '', text: '' }, right: { heading: '', text: '' } };
    case 'chart': return { layout, title, notes, source: null };
    case 'html': return { layout, title, notes, html: '', section: '', footnote: '', chrome: true };
  }
}

export type DeckSlide = { id: string; content: SlideContent };
/** The deck style guide: Design tokens plus a header and footer drawn on every HTML slide. */
const chromeHtml = z.string().max(20_000);
export const deckStyle = styleGuide.extend({ header: chromeHtml, footer: chromeHtml });
export type DeckStyle = z.infer<typeof deckStyle>;
export const deckStylePatch = stylePatch.extend({ header: chromeHtml.optional(), footer: chromeHtml.optional() });
export const slideSize = { width: 960, height: 540 } as const;
export const defaultDeckStyle: DeckStyle = {
  ...defaultStyleGuide,
  header: '',
  footer: '<div class="absolute inset-x-0 bottom-0 flex h-10 items-center justify-between px-12 font-mono text-[10px] tracking-wide text-muted">' +
    '<span>{{source}}</span><span>{{page}} / {{total}}</span></div>',
};
export type DeckRender = { css: string; images: Record<string, string> };
export type DeckDraft = { title: string; theme: DeckTheme; slides: DeckSlide[]; style?: DeckStyle };
export type DeckTarget = { id: string; revision: number };
export type SlideDeck = DeckDraft & DeckTarget & { canUndo: boolean; render?: DeckRender };
export type DeckSummary = DeckTarget & { title: string; slideCount: number; theme: DeckTheme };

const id = z.uuid();
const target = { id, revision: z.number().int().positive() };
const slideId = { slideId: id };
export const deckCreate = z.strictObject({
  title: deckTitle, theme: deckTheme.optional(), slides: z.array(slideContent).max(maxDeckSlides).optional(),
  style: deckStylePatch.optional(),
});
export const deckAddSlide = z.strictObject({ ...target, slide: slideContent, afterSlideId: id.optional(), index: z.number().int().min(0).optional() });
export const deckUpdateSlide = z.strictObject({ ...target, ...slideId, patch: slidePatch });
export const deckApplyTheme = z.strictObject({ ...target, theme: deckTheme });
export const deckGet = z.strictObject({ id });
export const deckUndo = z.strictObject(target);
const deckExportFormat = z.enum(['pptx', 'pdf']);
export type DeckExportFormat = z.infer<typeof deckExportFormat>;
export const deckExport = deckUndo.extend({ format: deckExportFormat });
export const deckRename = z.strictObject({ ...target, title: deckTitle });
export const deckMoveSlide = z.strictObject({ ...target, ...slideId, direction: z.enum(['up', 'down']) });
export const deckMoveTo = z.strictObject({ ...target, ...slideId, index: z.number().int().min(0) });
export const deckDuplicateSlide = z.strictObject({ ...target, ...slideId });
export const deckSetStyle = z.strictObject({ ...target, style: deckStylePatch });
export const deckMarkupSave = z.strictObject({ id, ...slideId, dataUrl: z.string().max(12_000_000).startsWith('data:image/'), note: z.string().max(2000) });
export const deckCapture = z.strictObject({ id, ...slideId });
export const deckRenderExport = z.strictObject({ id, format: z.enum(['pptx', 'pdf']) });
export const deckRemoveSlide = z.strictObject({ ...target, ...slideId });
export const deckRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list') }),
  deckGet.extend({ type: z.literal('get') }),
  deckCreate.extend({ type: z.literal('create') }),
  deckAddSlide.extend({ type: z.literal('add_slide') }),
  deckUpdateSlide.extend({ type: z.literal('update_slide') }),
  deckApplyTheme.extend({ type: z.literal('apply_theme') }),
  deckRename.extend({ type: z.literal('rename') }),
  deckMoveSlide.extend({ type: z.literal('move_slide') }),
  deckRemoveSlide.extend({ type: z.literal('remove_slide') }),
  deckMoveTo.extend({ type: z.literal('move_to') }),
  deckDuplicateSlide.extend({ type: z.literal('duplicate_slide') }),
  deckSetStyle.extend({ type: z.literal('set_style') }),
  deckUndo.extend({ type: z.literal('undo') }),
  deckExport.extend({ type: z.literal('export') }),
  z.strictObject({ type: z.literal('chart'), source: chartSource }),
  z.strictObject({ type: z.literal('image'), reference: libraryAsset }),
  deckMarkupSave.extend({ type: z.literal('markup_save') }),
  deckCapture.extend({ type: z.literal('capture') }),
  deckRenderExport.extend({ type: z.literal('render_export') }),
]);
/** UI request types served by the slides.* commands instead of deck.* ones. */
export const slidesCommandIds: Partial<Record<DeckRequest['type'], string>> = {
  markup_save: 'slides.markup.save', capture: 'slides.capture.image', render_export: 'slides.export',
};

export type DeckRequest = z.infer<typeof deckRequest>;
export type DeckEditRequest = Exclude<Extract<DeckRequest, DeckTarget>, { type: 'export' }>;
export type DeckExportReply = { name: string; libraryId: string; base64: string };
type Special = {
  list: DeckSummary[]; chart: ChartData; image: Uint8Array; markup_save: { saved: true };
  capture: { dataUrl: string; width: number; height: number }; render_export: DeckExportReply;
};
type DeckReply<C extends DeckRequest> = Special[Extract<C['type'], keyof Special>] | (C['type'] extends keyof Special ? never : SlideDeck);

export interface DecksBridge {
  request: <C extends DeckRequest>(input: C) => Promise<DeckReply<C>>;
  onChanged: (input: { listener: () => void }) => () => void;
}
