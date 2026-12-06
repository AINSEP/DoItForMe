import { z } from 'zod';
import { pieChartComponentId } from './chat-chart.ts';
import { circularChart, validSlices, viewChart, viewLabel, type CatalogProps } from './view-catalog.ts';
import { sidebarOrder, sidebarSection, type SidebarRequest } from './sidebar.ts';
import { savedFolderTreeWidth } from './file-layout.ts';

export const sidebarSections = z.partialRecord(sidebarSection, z.boolean());

export const interfaceFont = z.enum(['inter', 'geist']);
export type InterfaceFont = z.infer<typeof interfaceFont>;

export const displaySettings = z.object({
  locale: z.enum(['system', 'en', 'es']),
  theme: z.enum(['light', 'dark', 'system']),
  font: interfaceFont,
  wrapTabs: z.boolean(),
  hideAssistantButton: z.boolean(),
  chatHistoryOpen: z.boolean(),
  sidebarCollapsed: z.boolean().optional(),
  sidebarFilesPinned: z.boolean().optional(),
  folderTreeWidth: savedFolderTreeWidth.optional(),
  sidebarSections: sidebarSections.optional(),
  sidebarItems: z.record(z.string().min(1).max(200), z.boolean()).optional(),
  sidebarOrder: sidebarOrder.optional(),
  /** Automatic Agent Plugin guidance in chat: load, ask first, or never. */
  agentPlugins: z.enum(['auto', 'ask', 'off']).optional(),
});
export type DisplaySettings = z.infer<typeof displaySettings>;
export const displayUpdates = displaySettings.omit({ sidebarOrder: true }).partial().strict();
export type DisplayUpdates = z.infer<typeof displayUpdates>;
const legacyChart = z.strictObject({ components: z.tuple([z.strictObject({
  id: z.literal('root'), component: z.literal(pieChartComponentId),
  title: z.string().trim().min(1).max(120).optional(),
  data: z.array(z.strictObject({ name: z.string().trim().min(1).max(80), value: z.number().nonnegative() })).min(1).max(24),
})]) });

export const chartSpec = z.union([legacyChart, z.strictObject({ chart: viewChart })])
  .refine((spec) => {
    const { style, rows } = chartData(spec);
    return !circularChart(style) || validSlices(rows);
  }, 'Pie and donut charts need nonnegative values and a finite, positive total.');

export type ChartSpec = z.infer<typeof legacyChart> | { chart: CatalogProps<'Chart'> };
export type SavedChart = { id: string; spec: ChartSpec; viewId?: string };
export const chartChanges = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('rename'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('duplicate'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('pin'), id: z.uuid(), title: viewLabel }),
  z.strictObject({ action: z.literal('trash'), id: z.uuid() }),
  z.strictObject({ action: z.literal('restore'), id: z.uuid() }),
]);
export type ChartChange = z.infer<typeof chartChanges>;

export function chartData(spec: ChartSpec): CatalogProps<'Chart'> {
  if ('chart' in spec) return spec.chart;
  const { title, data } = spec.components[0];
  return { style: 'pie', title, rows: data };
}

export const APP_DATA_CHANNELS = {
  changed: 'difm:app:display-changed',
  readDisplay: 'difm:app:read-display',
  saveDisplay: 'difm:app:save-display',
  changeSidebar: 'difm:app:change-sidebar',
  listCharts: 'difm:app:list-charts',
  saveChart: 'difm:app:save-chart',
  changeChart: 'difm:app:change-chart',
  chartsChanged: 'difm:app:charts-changed',
} as const;

export interface AppDataBridge {
  onDisplayChanged?: (input: { listener: () => void }) => () => void;
  readDisplay: (legacy: Omit<DisplaySettings, 'locale' | 'font'> & Partial<Pick<DisplaySettings, 'locale' | 'font'>>) => Promise<DisplaySettings>;
  saveDisplay: (settings: DisplayUpdates) => Promise<void>;
  changeSidebar: (request: SidebarRequest) => Promise<void>;
  onChartsChanged: (input: { listener: () => void }) => () => void;
  changeChart: (change: ChartChange) => Promise<{ id: string }>;
  listCharts: () => Promise<SavedChart[]>;
  saveChart: (spec: ChartSpec) => Promise<{ id: string }>;
}
