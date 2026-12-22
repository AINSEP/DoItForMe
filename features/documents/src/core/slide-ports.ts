import type { ChartData, ChartSource, DeckExportFormat, SlideContent, SlideDeck } from '@difm/contracts';
import type { CapturePageScreenshot, PageScreenshotCapture } from '@jini-ai/core/contracts/site/agentic-dom';
export type SlideAssets = {
  chart(source: ChartSource): Promise<ChartData>;
  image(reference: string, variant?: 'thumbnail'): Promise<Uint8Array>;
  authorize(chatId: string, reference: string, kind: 'image' | 'chart', approved?: readonly string[]): void;
};
export type SlideDocuments = (deck: SlideDeck, index: number, draft?: SlideContent) => Promise<string>;
type SlideTextRun = {
  text: string; font: string; size: number; bold: boolean; italic: boolean; underline: boolean;
  color: string; alpha: number; spacing: number;
};
/** Matches the shared PowerPoint writer's text boxes; core may not import that package. */
type SlideText = {
  boxes: {
    x: number; y: number; w: number; h: number; align: 'left' | 'center' | 'right' | 'justify';
    lineHeight?: number | undefined; wrap?: boolean | undefined; runs: SlideTextRun[];
  }[];
  /** True when some text stayed in the picture. */
  pictureText: boolean;
};
export type SlideCapture = {
  load(html: string): Promise<void>;
  captureScreenshot(...args: Parameters<CapturePageScreenshot>): Promise<Extract<PageScreenshotCapture, { bytes: Uint8Array }>>;
  print(): Promise<Uint8Array>;
  /** Returns the loaded slide's text and hides exactly that text, for the next screenshot. */
  separateText?(): Promise<SlideText>;
  close(): Promise<void>;
};
export type OpenSlideCapture = (input: { scale: number; signal?: AbortSignal }) => Promise<SlideCapture>;
export type PdfMerger = (input: { title: string; pages: AsyncIterable<Uint8Array> }) => Promise<Uint8Array>;
export type PresentationFile = { name: string; bytes: Uint8Array };
export type PresentationImage = PresentationFile & { mime: string };
/** `saveImages` keeps all the pictures or none, and returns their `LIB:` references in order. */
export type PresentationReader = (input: {
  file: PresentationFile; saveImages: (images: readonly PresentationImage[]) => Promise<string[]>; signal?: AbortSignal;
}) => Promise<{ title: string; slides: SlideContent[]; omitted: number }>;
export type Presentations = {
  /** Reads a Library file. With a chatId, only a file that chat may see. */
  open(input: { reference: string; chatId?: string; approved?: readonly string[] }): Promise<PresentationFile>;
  read: PresentationReader;
  saveImages(images: readonly PresentationImage[], options: { chatId?: string; signal?: AbortSignal }): Promise<string[]>;
};
export type SlideRenderer = {
  capture(html: string, signal?: AbortSignal): Promise<string>;
  render(deck: SlideDeck, documents: SlideDocuments, format: DeckExportFormat, index: number, signal?: AbortSignal): Promise<Uint8Array>;
};
