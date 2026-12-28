import {
  deckAddSlide as engineAddSlide, deckCreate as engineCreate, deckMoveTo as engineMoveTo, deckPreview as enginePreview,
  deckUpdateSlide as engineUpdateSlide, libraryAsset, chartSource, deckApplyTheme, deckDuplicateSlide, deckExport, deckGet,
  deckMoveSlide, deckRemoveSlide, deckRename, deckSetStyle, deckUndo, slideContent as engineContent, slidePatch as enginePatch,
  type DeckImportPort,
} from '@jini-ai/office/slides';
import { z } from 'zod';

export {
  blankSlide, chartSource, deckAddress, deckApplyTheme, deckCapture, deckDuplicateSlide, deckExport, deckExportMime,
  deckExportName, deckGet, deckMarkupSave, deckMoveSlide, deckPresent, deckRemoveSlide, deckRename,
  deckSaved, deckSetStyle, deckStyle, deckStylePatch, deckTheme, deckTitle, deckUndo, defaultDeckStyle, escapeHtml, htmlSlide,
  isHtmlDeck, libraryAsset, libraryRefs, maxChromeHtml, maxSlideHtml, slideLayout, slideSize,
} from '@jini-ai/office/slides';
export type {
  ChartData, ChartSource, DeckDownload, DeckDraft, DeckEditRequest, DeckExportFormat, DeckRequest, DecksBridge,
  DeckSlide, DeckStyle, DeckSummary, DeckTarget, DeckTheme, SlideContent, SlideDeck, SlideLayout, SlidePatch,
  SlideScreenshot,
} from '@jini-ai/office/slides';

/** The engine's PowerPoint reader, as its import port takes it. */
export type PresentationSourcePort = DeckImportPort<unknown>['read'];

export const deckChannels = { request: 'difm:decks:request', changed: 'difm:decks:changed' } as const;
export const chatDeckComponentId = 'DifmSlideDeck';

export const maxDeckSlides = 60;

// The engine also accepts a chart style that this app's structured exporter does not draw, so it is not offered.
const [titleSlide, bulletSlide, imageSlide, columnSlide, chartSlide, designedSlide] = engineContent.options;
export const slideContent = z.discriminatedUnion('layout',
  [titleSlide, bulletSlide, imageSlide, columnSlide, chartSlide.omit({ chartType: true }), designedSlide]);
export const slidePatch = enginePatch.omit({ chartType: true });
const position = z.number().int().min(1).max(maxDeckSlides);
export const deckCreate = engineCreate.extend({ slides: z.array(slideContent).min(1).max(maxDeckSlides).optional() });
export const deckAddSlide = engineAddSlide.extend({ slide: slideContent, position: position.optional() });
export const deckMoveTo = engineMoveTo.extend({ position });
export const deckUpdateSlide = engineUpdateSlide.extend({ patch: slidePatch });
export const deckPreview = enginePreview.extend({ draft: slideContent.optional() });
export const deckImport = z.strictObject({ source: libraryAsset });
// The screen's request boundary validates with this app's limits.
export const deckRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list') }),
  deckGet.extend({ type: z.literal('get') }),
  deckGet.extend({ type: z.literal('open') }),
  deckCreate.extend({ type: z.literal('create') }),
  deckAddSlide.extend({ type: z.literal('add_slide') }),
  deckUpdateSlide.extend({ type: z.literal('update_slide') }),
  deckApplyTheme.extend({ type: z.literal('apply_theme') }),
  deckRename.extend({ type: z.literal('rename') }),
  deckMoveSlide.extend({ type: z.literal('move_slide') }),
  deckRemoveSlide.extend({ type: z.literal('remove_slide') }),
  deckDuplicateSlide.extend({ type: z.literal('duplicate_slide') }),
  deckMoveTo.extend({ type: z.literal('move_to') }),
  deckSetStyle.extend({ type: z.literal('set_style') }),
  deckPreview.extend({ type: z.literal('preview') }),
  deckUndo.extend({ type: z.literal('undo') }),
  deckExport.required({ id: true, revision: true }).extend({ type: z.literal('export') }),
  z.strictObject({ type: z.literal('chart'), source: chartSource }),
  z.strictObject({ type: z.literal('image'), reference: libraryAsset }),
]);
