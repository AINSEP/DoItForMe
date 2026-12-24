import type { ComponentPropsWithRef, ComponentType, FormEvent, ReactNode } from 'react';
import type { CanvasAdd, CanvasCard, CanvasMove, CatalogProps, ChartChange, ChartOpen, ChartSave, ChartSearch, LibraryItem, LibraryPage, SavedChart, SheetsBridge } from '@difm/contracts';
import type { Translate } from '../types.ts';
type Chart = CatalogProps<'Chart'>;

export type ChartLibrary = (filter: { tag?: string; query?: string; offset: number; limit: number }) => Promise<LibraryPage>;
export type ChartSources = { library: ChartLibrary; sheets?: SheetsBridge };
export type ChartStore = { saveChart(input: { chart: Chart }): Promise<{ id: string }>; changeChart(input: ChartChange): Promise<{ id: string }> };
export type CanvasPlacement = { id: string; x: number; y: number; w: number; h: number };
/** Typed command port for the board and named saves. The composition binds it to the renderer command bridge. */
export type CanvasCommands = {
  list(): Promise<{ columns: number; cards: CanvasCard[] }>;
  add(input: CanvasAdd): Promise<CanvasPlacement>;
  move(input: CanvasMove): Promise<CanvasPlacement>;
  remove(input: { id: string }): Promise<{ id: string }>;
  restore(input: { id: string }): Promise<{ id: string }>;
  undo(): Promise<{ status: 'undone' | 'redone' | 'empty' | 'changed' }>;
  redo(): Promise<{ status: 'undone' | 'redone' | 'empty' | 'changed' }>;
  save(input: ChartSave): Promise<{ id: string; cardId: string }>;
  search(input: ChartSearch): Promise<SavedChart[]>;
  open(input: ChartOpen): Promise<CanvasPlacement & { savedId: string }>;
  onChanged(input: { listener(): void }): () => void;
};
export type PlaygroundUi = {
  IconButton: ComponentType<ComponentPropsWithRef<'button'> & { label: string; icon: string }>;
  WorkspaceDialog: ComponentType<{ title: string; size?: 'small' | 'medium'; onClose: () => void; children: ReactNode }>;
  DialogForm: ComponentType<{ children: ReactNode; actions: ReactNode; onSubmit: (event: FormEvent<HTMLFormElement>) => void }>;
  t: Translate;
  Glyph: ComponentType<{ name: string }>;
  PageHeading: ComponentType<{ title: string }>;
  EmptyState: ComponentType<{ title: string; action: ReactNode }>;
  NumericChart: ComponentType<Chart & { compact?: boolean }>;
  DeveloperCanvas: ComponentType;
  TabBar: ComponentType<{ tabs: { id: string; label: string; icon: ReactNode }[]; active: string; group: string; label: string; select: (id: string) => void }>;
  TabPanel: ComponentType<{ group: string; active: string; children: ReactNode }>;
  useSheetFiles(library: ChartLibrary): { files?: LibraryItem[]; query: string; search: (value: string) => void; error: boolean };
  useWorksheetNames(sheets: SheetsBridge, id: string): { names?: string[]; error: boolean; retry: () => void };
  useSavedCharts(): { charts?: SavedChart[]; notice: boolean; refresh: () => void };
  useChartEditor(bridge: ChartSources, add: (chart: Chart) => Promise<unknown>, onAdded: () => void): {
    source: 'paste' | 'sheet' | 'collection' | 'chat'; select: (value: 'paste' | 'sheet' | 'collection' | 'chat') => void;
    chart?: Chart; error: string; busy: boolean; preview: (event: FormEvent<HTMLFormElement>) => Promise<void>;
    add: () => Promise<void>; clear: () => void;
  };
  useChartActions(store: ChartStore, refresh: () => void): {
    error: boolean; busy: boolean; trashed: string; change: (input: ChartChange) => Promise<boolean>;
  };
};
