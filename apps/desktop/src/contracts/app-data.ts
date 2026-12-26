import { z } from 'zod';
import { cliAccessKeys, type ChartChange, type ChartSpec, type CliAccessKey, type SavedChart } from '@difm/contracts';
import { sidebarOrder, sidebarSection, type SidebarRequest } from './sidebar.ts';
import { savedFolderTreeWidth } from './file-layout.ts';

export const sidebarSections = z.partialRecord(sidebarSection, z.boolean());

export const interfaceFont = z.enum(['inter', 'geist']);
export type InterfaceFont = z.infer<typeof interfaceFont>;
export const defaultInterfaceFont: InterfaceFont = 'inter';

/** Full CLI access for messages the person types; an unset switch is on. */
export const cliAccessSettings = z.object(Object.fromEntries(cliAccessKeys.map((key) => [key, z.boolean().optional()])) as Record<CliAccessKey, z.ZodOptional<z.ZodBoolean>>).strict();

export const displaySettings = z.object({
  locale: z.enum(['system', 'en', 'es']),
  theme: z.enum(['light', 'dark', 'system']),
  font: interfaceFont,
  aiErrorDetails: z.boolean().optional(),
  wrapTabs: z.boolean(),
  hideAssistantButton: z.boolean(),
  chatHistoryOpen: z.boolean(),
  chatDoneLine: z.boolean().optional(),
  chatThinking: z.boolean().optional(),
  chatToolCalls: z.enum(['show', 'collapsed', 'hidden']).optional(),
  /** A person closing the assistant panel or app window stops the running answer. Unset is off. */
  stopOnExit: z.boolean().optional(),
  cliAccess: cliAccessSettings.optional(),
  sidebarCollapsed: z.boolean().optional(),
  sidebarFilesPinned: z.boolean().optional(),
  folderTreeWidth: savedFolderTreeWidth.optional(),
  sidebarSections: sidebarSections.optional(),
  sidebarItems: z.record(z.string().min(1).max(200), z.boolean()).optional(),
  sidebarOrder: sidebarOrder.optional(),
  /** Pages where the user turned "Show examples" on, by page ID from examples.list. */
  examplesShown: z.record(z.string().min(1).max(100), z.boolean()).optional(),
  /** Automatic Agent Plugin guidance in chat: load, ask first, or never. */
  agentPlugins: z.enum(['auto', 'ask', 'off']).optional(),
});
export type DisplaySettings = z.infer<typeof displaySettings>;
export const displayUpdates = displaySettings.omit({ sidebarOrder: true }).partial().strict();
export type DisplayUpdates = z.infer<typeof displayUpdates>;
export { chartChanges, chartData, chartSpec, type ChartChange, type ChartSpec, type SavedChart } from '@difm/contracts';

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
