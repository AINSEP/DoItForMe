import type { ComponentType, HTMLAttributes, ReactNode } from 'react';
import type { EditorImageSource } from '@jini-ai/office/docs/tiptap';
import type { AssistantObject, EditorAddress, EditorDownload, EditorSelection, EditorSnapshot,
  EmbeddedPatch, ImageUrlResult, LiveDocumentOperation, LiveDocumentSnapshot, editorExportInput } from '@difm/contracts';
import type { z } from 'zod';
import type { SheetDocument } from '@difm/sheets';
import type { Translate } from '../types.ts';

export type EditorControls = {
  busy: boolean;
  dirty: boolean;
  markDirty(value: boolean): void;
  patch(prepare: EmbeddedPatch | (() => Promise<EmbeddedPatch>)): Promise<EditorSnapshot | undefined>;
  exportFile(format: 'csv' | 'xlsx' | 'docx' | 'pdf' | 'md' | 'html', sheet?: string): Promise<void | undefined>;
  incoming?: EditorSnapshot;
  error: string;
};

type Addressed = EditorAddress & { revision: number };
type DocumentContext = EditorAddress & { title: string };
type LiveHandlers = {
  apply(operation: Extract<LiveDocumentOperation, { type: 'read' | 'update' }>): LiveDocumentSnapshot | undefined;
  save(operation: Extract<LiveDocumentOperation, { type: 'save' }>): Promise<number>;
};

export type EditorUi = {
  t: Translate;
  onChanged(listener: () => void): () => void;
  onNotesChanged(listener: () => void): (() => void) | undefined;
  open(input: EditorAddress): Promise<EditorSnapshot>;
  patch(input: Addressed & { patch: EmbeddedPatch }): Promise<EditorSnapshot>;
  selection(input: Addressed & { selection: EditorSelection | null }): Promise<unknown>;
  reportSelection(error: unknown): void;
  readImageUrl(url: string): Promise<ImageUrlResult>;
  exportFile(input: z.input<typeof editorExportInput>): Promise<EditorDownload>;
  download(file: EditorDownload): void;
  registerLiveDocument(address: EditorAddress, handlers: LiveHandlers): () => void;
  focusDocument(input: DocumentContext): void;
  selectObject(input: AssistantObject): void;
  clearObject(id: string, kind: 'doc' | 'sheet', node?: string): void;
  pageEntity(input: Addressed & { kind: 'doc' | 'sheet'; title: string }, fullScreen: boolean): Record<string, string>;
  useImageSource(): EditorImageSource | undefined;
  ask(): void;
  Glyph: ComponentType<{ name: string; size: number }>;
  EditorGlyph(props: { name: string }): ReactNode;
  IconButton: ComponentType<{ label: string; icon: string; disabled?: boolean; onClick(): void; 'aria-pressed'?: boolean }>;
  Workbook: ComponentType<WorkbookProps>;
  NumericChart: ComponentType<{ rows: { name: string; value: number }[]; style: 'bar' | 'line' | 'area' | 'pie' }>;
  /** Shows its children beside the open file's tab, or in place when there is no tab row. */
  FileTools: ComponentType<{ children: ReactNode }>;
  FileDropHint: ComponentType<{ label: string; over: boolean; busy: boolean }>;
  useFileDrop(input: EditorAddress & { snapshot?: EditorSnapshot; enabled: boolean; blocked: boolean }): {
    handlers?: HTMLAttributes<HTMLElement>;
    visible: boolean;
    label: string;
    over: boolean;
    busy: boolean;
    error: string;
    status: string;
  };
};

export type GridSelection = { sheet: string; range?: string };
export type WorkbookGrid = {
  stylesOmitted: boolean;
  capture(): string;
  csv(): { sheet: string; bytes: Uint8Array };
  editing(): boolean;
  selection(): GridSelection | undefined;
  activeSheet(): string;
  setDark(value: boolean): void;
  setLocale(locale: string): void;
  dispose(input: Record<string, never>): void;
};
export type MountWorkbookGrid = (input: {
  container: HTMLElement; name: string; document: SheetDocument;
  full: boolean; dark: boolean; locale: string;
  onChange(): void; onEditing(): void; onSelection(selection: GridSelection): void;
  initialSelection?: GridSelection;
  restore?: string;
}) => WorkbookGrid;

export type WorkbookProps = {
  ui: EditorUi;
  snapshot: Extract<EditorSnapshot, { kind: 'Spreadsheet' }>;
  editor: EditorControls;
  readOnly: boolean;
  fullScreen?: boolean;
  address: EditorAddress;
};
