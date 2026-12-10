import type { ComponentPropsWithRef, ComponentType, DragEvent, ReactNode } from 'react';
import type { I18nContextValue, RemixIcon } from '@jini-ai/ui';
import type { AssistantObject, ContextEntity, LibraryImport, LibraryPort, SlideDeck, StyleGuide } from '@difm/contracts';
import type { PdfBridge, PdfEdits, PdfFillDraftInput, PdfFillDraftResult, PdfSignatureResponse, PdfSigningBridge, PdfViewChanges, PdfViewState, PdfPageObservation, SheetsBridge, deckCapture, deckMarkupSave, deckPresent } from '@difm/contracts';
import type { ChartData, ChartSource, DeckEditRequest, DecksBridge, PdfLibraryEntry } from '@difm/contracts';
import type { PdfViewerPort } from '@difm/pdf';
import type { z } from 'zod';

export type Translate = I18nContextValue['t'];
export type LibraryBridge = LibraryPort<File>;
export type WorkbookPickerPorts = { library: LibraryBridge; sheets?: SheetsBridge };

type RenderActions = {
  'files.back': [z.input<typeof import('@difm/contracts/files').backInput>, unknown];
  'pdf.undo_remove_field': [{ id: string; fieldId: string }, unknown];
  'pdf.set_view': [{ id: string } & PdfViewChanges, PdfViewState];
  'pdf.observe_page': [PdfPageObservation, PdfViewState];
  'pdf.start_signing': [{ id: string }, PdfViewState];
  'pdf.signingEdit': [Parameters<PdfSigningBridge['update']>[0], Awaited<ReturnType<PdfSigningBridge['update']>>];
  'pdf.finish_signing': [Parameters<PdfSigningBridge['finish']>[0], unknown];
  'pdf.signingAdopt': [Parameters<PdfSigningBridge['adopt']>[0], unknown];
  'pdf.signingRespond': [PdfSignatureResponse, { saved: boolean }];
  'pdf.export': [PdfEdits, Awaited<ReturnType<PdfBridge['save']>>];
  'pdf.fill': [PdfFillDraftInput, PdfFillDraftResult];
  'deck.open': [{ id: string }, SlideDeck];
  'deck.present': [z.input<typeof deckPresent>, { route: string }];
  'deck.capture': [z.input<typeof deckCapture>, { dataUrl: string; width: number; height: number }];
  'deck.save_markup': [z.input<typeof deckMarkupSave>, unknown];
};
type Tabs = { id: string; label: string; icon?: ReactNode; tag?: string; handle?: string };
type Close = { onClose: () => void };
type ButtonProps = Omit<ComponentPropsWithRef<'button'>, 'type' | 'title' | 'aria-label'> & { label: string; icon: string };

export type SlideAssetReader = { image(reference: string): Promise<Uint8Array>; chart(source: ChartSource): Promise<ChartData> };
export interface SlideExportControls {
  exportDeck(input: { id: string; revision: number; format: import('@difm/contracts').DeckExportFormat; slideId?: string }): Promise<SlideDeck | { name: string; bytes: Uint8Array }>;
  deliverDownload(blob: Blob, name: string): void;
  slideAssets: SlideAssetReader;
}

export interface DocumentsUi extends SlideExportControls {
  ViewerSheet: ComponentType<{
    open: boolean; height: number; active: string; tabs: readonly { id: string; label: string }[];
    onClose(): void; onOpen(): void; onResize(height: number): void; onSelect(id: string): void;
    summary?: ReactNode; content?: ReactNode; children: ReactNode;
  }>;
  bindPdfViewer(input: { bridge: PdfBridge }): PdfViewerPort<HTMLCanvasElement>;
  readPdfView(id: string): Promise<PdfViewState>;
  pickPdfs(bridge: PdfBridge): Promise<PdfLibraryEntry[]>;
  renamePdf(input: { id: string; name: string }): Promise<PdfLibraryEntry>;
  sharePdf(input: { id: string; shared: boolean }): Promise<void>;
  trashLibraryFile(id: string): Promise<unknown>;
  exportLibraryFile(id: string): Promise<boolean>;
  createDeck(title: string): Promise<SlideDeck>;
  editDeck(request: DeckEditRequest): Promise<SlideDeck>;
  invoke<Key extends keyof RenderActions>(key: Key, input: RenderActions[Key][0]): Promise<RenderActions[Key][1]>;
  useT(): Translate;
  useFormats(): { t: Translate; locale: string; number(value: number, options?: Intl.NumberFormatOptions): string;
    date(value: Date | number, options?: Intl.DateTimeFormatOptions): string; list(values: readonly string[]): string };
  usePageHash(): string;
  useLibraryAction(): { run(input: { work: () => Promise<string | void> }): Promise<void>; status: string; error: string; busy: boolean };
  useLibraryQuery<T>(input: { bridge: LibraryBridge; read: () => Promise<T> }): { data?: T; error?: string } | undefined;
  useFileDrop(receive: (files: File[]) => void, disabled?: boolean): { over: boolean; handlers: {
    'data-file-drag'?: boolean; onDragOverCapture(event: DragEvent): void; onDragLeaveCapture(event: DragEvent): void; onDropCapture(event: DragEvent): void } };
  useSave(onClose: () => void): { busy: boolean; error: string; setError(error: string): void; run(work: () => Promise<unknown>, fallback: string): Promise<void> };
  diagnostic(message: string, t: Translate, number?: (value: number) => string): string;
  pageEntity(entity: ContextEntity, selected?: boolean): Record<string, string | undefined>;
  pageTab(tab: string): Record<string, string>;
  selectAssistantObject(object: Extract<AssistantObject, { kind: 'pdf' }>): void;
  clearAssistantObject(id: string, kind: 'pdf'): void;
  composeForAssistant(text: string): void;
  importMessage(result: LibraryImport, t: Translate, locale: string): string;
  formatSize(input: { size: number }, locale: string): string;
  libraryError(input: { error: unknown }): string;
  dropLibraryFiles(library: LibraryBridge, files: File[]): Promise<LibraryImport>;
  signatureInitialsFont: string;
  signatureInk: string;
  signatureFontStacks: Record<'Great Vibes' | 'Allura' | 'Sacramento', string>;
  IconButton: ComponentType<ButtonProps>;
  Glyph: typeof RemixIcon;
  DialogX: ComponentType<Close & { disabled?: boolean; label?: string }>;
  FileDropHint: ComponentType<{ label: string; over?: boolean; busy?: boolean }>;
  RecordBacklinks: ComponentType<{ kind: 'pdf'; id: string }>;
  PageHeading: ComponentType<{ kicker?: string; title: string; description?: string; actions?: ReactNode }>;
  EmptyState: ComponentType<{ title: string; hint?: string; action?: ReactNode }>;
  PageDialog: ComponentType<{ title: string; close: () => void; children: ReactNode }>;
  TabBar: ComponentType<{ tabs: readonly Tabs[]; active: string; select(id: string): void; group: string; label: string }>;
  TabPanel: ComponentType<{ group: string; active: string; children: ReactNode }>;
  DesignModal: ComponentType<Close & { title: string; children: ReactNode; className?: string }>;
  DialogActions: ComponentType<Close & { busy: boolean; label: string; disabled?: boolean }>;
  ShapeFields: ComponentType<{ draft: StyleGuide; update(patch: Partial<StyleGuide>): void }>;
  ColorFields: ComponentType<{ value: StyleGuide['colors']; onChange(colors: StyleGuide['colors']): void }>;
}
