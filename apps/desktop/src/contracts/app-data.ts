import { z } from 'zod';
import { pieChartSurface } from './chat-chart.ts';

export const displaySettings = z.object({
  locale: z.enum(['system', 'en', 'es']),
  theme: z.enum(['light', 'dark', 'system']),
  wrapTabs: z.boolean(),
  hideAssistantButton: z.boolean(),
  chatHistoryOpen: z.boolean(),
});
export type DisplaySettings = z.infer<typeof displaySettings>;
export type ChartSpec = ReturnType<typeof pieChartSurface.parse>;
export type SavedChart = { id: string; spec: ChartSpec };

export const APP_DATA_CHANNELS = {
  changed: 'difm:app:display-changed',
  readDisplay: 'difm:app:read-display',
  saveDisplay: 'difm:app:save-display',
  listCharts: 'difm:app:list-charts',
  saveChart: 'difm:app:save-chart',
} as const;

export interface AppDataBridge {
  onDisplayChanged?: (input: { listener: () => void }) => () => void;
  readDisplay: (legacy: Omit<DisplaySettings, 'locale'> & Partial<Pick<DisplaySettings, 'locale'>>) => Promise<DisplaySettings>;
  saveDisplay: (settings: Partial<DisplaySettings>) => Promise<void>;
  listCharts: () => Promise<SavedChart[]>;
  saveChart: (spec: ChartSpec) => Promise<{ id: string }>;
}
