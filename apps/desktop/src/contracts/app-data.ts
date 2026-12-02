import { z } from 'zod';
import { pieChartComponentId } from './chat-chart.ts';
import { circularChart, validSlices, viewChart, viewLabel, type CatalogProps } from './view-catalog.ts';

export const sidebarSectionLabels = {
  work: 'Work', office: 'Office', tasks: 'Tasks', files: 'Files', studio: 'Studio',
  addons: 'Add-ons', administration: 'Administration', custom: 'Custom', pinnedViews: 'Pinned views',
} as const;
export const sidebarSection = z.enum(Object.keys(sidebarSectionLabels) as (keyof typeof sidebarSectionLabels)[]);
export type SidebarSection = z.infer<typeof sidebarSection>;
export const sidebarSections = z.partialRecord(sidebarSection, z.boolean());

export const displaySettings = z.object({
  locale: z.enum(['system', 'en', 'es']),
  theme: z.enum(['light', 'dark', 'system']),
  wrapTabs: z.boolean(),
  hideAssistantButton: z.boolean(),
  chatHistoryOpen: z.boolean(),
  sidebarCollapsed: z.boolean().optional(),
  sidebarSections: sidebarSections.optional(),
});
export type DisplaySettings = z.infer<typeof displaySettings>;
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
  listCharts: 'difm:app:list-charts',
  saveChart: 'difm:app:save-chart',
  changeChart: 'difm:app:change-chart',
  chartsChanged: 'difm:app:charts-changed',
} as const;

export interface AppDataBridge {
  onDisplayChanged?: (input: { listener: () => void }) => () => void;
  readDisplay: (legacy: Omit<DisplaySettings, 'locale'> & Partial<Pick<DisplaySettings, 'locale'>>) => Promise<DisplaySettings>;
  saveDisplay: (settings: Partial<DisplaySettings>) => Promise<void>;
  onChartsChanged: (input: { listener: () => void }) => () => void;
  changeChart: (change: ChartChange) => Promise<{ id: string }>;
  listCharts: () => Promise<SavedChart[]>;
  saveChart: (spec: ChartSpec) => Promise<{ id: string }>;
}
