import type { ComponentType, FormEvent, ReactNode } from 'react';
import type { CatalogProps, LibraryItem, LibraryPage, SheetsBridge } from '@difm/contracts';
import type { Translate } from '../types.ts';
type Chart = CatalogProps<'Chart'>;

export type ChartChange = { id: string } & ({ action: 'rename' | 'duplicate' | 'pin'; title: string } | { action: 'trash' | 'restore' });
export type SavedChart = { id: string; chart: Chart; viewId?: string };
export type ChartLibrary = (filter: { tag?: string; query?: string; offset: number; limit: number }) => Promise<LibraryPage>;
export type ChartSources = { library: ChartLibrary; sheets?: SheetsBridge };
export type ChartStore = { saveChart(input: { chart: Chart }): Promise<{ id: string }>; changeChart(input: ChartChange): Promise<{ id: string }> };
export type PlaygroundUi = {
  t: Translate;
  Glyph: ComponentType<{ name: string }>;
  PageHeading: ComponentType<{ title: string; kicker: string }>;
  EmptyState: ComponentType<{ title: string; action: ReactNode }>;
  NumericChart: ComponentType<Chart & { compact?: boolean }>;
  DeveloperCanvas: ComponentType;
  TabBar: ComponentType<{ tabs: { id: string; label: string; icon: ReactNode }[]; active: string; group: string; label: string; select: (id: string) => void }>;
  TabPanel: ComponentType<{ group: string; active: string; children: ReactNode }>;
  useSheetFiles(library: ChartLibrary): { files?: LibraryItem[]; query: string; search: (value: string) => void; error: boolean };
  useWorksheetNames(sheets: SheetsBridge, id: string): { names?: string[]; error: boolean };
  useSavedCharts(): { charts?: SavedChart[]; notice: boolean; refresh: () => void };
  useChartEditor(bridge: ChartSources, store: ChartStore, onSaved: (id: string) => void): {
    source: 'paste' | 'sheet' | 'collection' | 'chat'; select: (value: 'paste' | 'sheet' | 'collection' | 'chat') => void;
    chart?: Chart; error: string; busy: boolean; preview: (event: FormEvent<HTMLFormElement>) => Promise<void>;
    save: () => Promise<void>; clear: () => void;
  };
  useChartActions(store: ChartStore, refresh: () => void): {
    error: boolean; busy: boolean; trashed: string; change: (input: ChartChange) => Promise<boolean>;
  };
};
