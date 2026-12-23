import {
  deckAddSlide as engineAddSlide, deckCreate as engineCreate, deckMoveTo as engineMoveTo, deckPreview as enginePreview,
  deckUpdateSlide as engineUpdateSlide, libraryAsset, slideContent as engineContent, slidePatch as enginePatch,
} from '@jini-ai/office/slides';
import { z } from 'zod';

export {
  blankSlide, chartSource, deckAddress, deckApplyTheme, deckCapture, deckDuplicateSlide, deckExport, deckExportMime,
  deckExportName, deckGet, deckMarkupSave, deckMoveSlide, deckPresent, deckRemoveSlide, deckRename, deckRequest,
  deckSaved, deckSetStyle, deckStyle, deckStylePatch, deckTheme, deckTitle, deckUndo, defaultDeckStyle, escapeHtml, htmlSlide,
  isHtmlDeck, libraryAsset, libraryRefs, maxChromeHtml, maxSlideHtml, slideLayout, slideSize,
} from '@jini-ai/office/slides';
export type {
  ChartData, ChartSource, DeckDownload, DeckDraft, DeckEditRequest, DeckExportFormat, DeckRequest, DecksBridge,
  DeckSlide, DeckStyle, DeckSummary, DeckTarget, DeckTheme, SlideContent, SlideDeck, SlideLayout, SlidePatch,
  SlideScreenshot,
} from '@jini-ai/office/slides';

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
