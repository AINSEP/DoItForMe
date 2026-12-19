import { randomUUID } from 'node:crypto';
import { revisionBinding, StaleInverseError } from '@difm/commands';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { APP_DATA_CHANNELS, defaultInterfaceFont, displaySettings, displayUpdates, type DisplayUpdates } from '../contracts/app-data.ts';
import { z } from 'zod';
import { registerSavedCharts } from './saved-charts.ts';
import type { ViewStore } from './composition/bridges/views-storage.ts';
import { command, userCall, type DesktopRegistry } from './commands/service.ts';
import { emptyInput, jsonOutput } from './commands/actions.ts';
import type { AppValues } from './app-values.ts';
import { registerSidebarCommands } from './commands/sidebar.ts';
import { registerExampleCommands } from './commands/examples.ts';
import { versionedSidebarOrder } from '../contracts/sidebar.ts';

/** Per-key maps merge into the saved map, so one change never drops the others. */
const mergedKeys = ['sidebarItems', 'sidebarSections', 'examplesShown'] as const;

function applyDisplayUpdates(values: AppValues, updates: DisplayUpdates) {
  const entries: [string, unknown][] = Object.entries(updates)
    .filter(([key, value]) => value !== undefined && !(mergedKeys as readonly string[]).includes(key));
  for (const key of mergedKeys) {
    if (!updates[key]) continue;
    const previous = displaySettings.shape[key].parse(values.read({ key }));
    entries.push([key, { ...previous, ...updates[key] }]);
  }
  values.setAll({ entries });
}

export function registerSettings({ registry, values, changed }: { registry: DesktopRegistry; values: AppValues; changed: () => void }) {
  const storedSettings = displaySettings.partial();
  // Reads migrate an old sidebar order; what the command reports is always the versioned one.
  const reportedSettings = displaySettings.extend({ sidebarOrder: versionedSidebarOrder.optional() }).partial();
  const keys = Object.keys(displaySettings.shape);
  const read = (names: string[]) => Object.fromEntries(names.map((key) => [key, values.read({ key })]));
  const saved = () => {
    const stored = storedSettings.parse(read(keys));
    return reportedSettings.parse({ ...stored, aiErrorDetails: stored.aiErrorDetails ?? true });
  };
  registry.register(command({ output: jsonOutput,
    id: 'settings.get', description: 'Read saved app display preferences, including aiErrorDetails (AI access to recent errors), the interface font and sidebar and folder tree width overrides. Use get_page_context for the effective layout of the current page.', risk: 'read',
    input: emptyInput, apply: saved, background: true,
  }));
  registry.register(command({
    id: 'settings.set', description: 'Change app language (locale), theme, interface font (inter or geist), tab wrapping, chat history, or Agent Plugin guidance (agentPlugins: auto, ask or off). Set sidebarCollapsed to true for an icon rail or false to expand normal navigation. On Folders, Media, Library and Viewer, set sidebarFilesPinned to true to keep navigation open or false for the automatic rail. Set folderTreeWidth to a preferred width of 224–520 pixels. Use sidebarSections to expand or collapse sections and sidebarItems to show or hide page IDs from sidebar.list. Set aiErrorDetails to change AI access to recent error details with approval. Unspecified preferences are preserved.',
    risk: 'local-reversible', input: displayUpdates, output: reportedSettings, background: true,
    agentNeedsPerson: (input) => input.aiErrorDetails !== undefined,
    approvalBinding: revisionBinding('1', 'settings.set', displayUpdates, () => [{ kind: 'setting', id: 'aiErrorDetails', version: String(saved().aiErrorDetails) }]),
    approval: ({ aiErrorDetails }) => ({
      title: 'AI access to recent error details',
      detail: aiErrorDetails ? 'Let the AI read recent error details' : 'Stop the AI from reading recent error details',
      confirmLabel: aiErrorDetails ? 'Allow access' : 'Turn off access',
    }),
    apply: (input) => { applyDisplayUpdates(values, input); changed(); return saved(); },
    inverse: (input) => {
      // Undo must not change this permission without a fresh approval.
      if (input.aiErrorDetails !== undefined) return () => undefined;
      const names = Object.keys(input);
      const previous = read(names);
      return (expected) => () => {
        if (names.some((key) => JSON.stringify(values.read({ key })) !== JSON.stringify(expected[key as keyof typeof expected]))) {
          throw new StaleInverseError('These preferences changed.');
        }
        values.restore({ entries: Object.entries(previous) });
        changed();
      };
    },
  }));
}

export function registerAppDataIpc({ db, ipcMain, assertSender, values, registry, publishChange, views, sidebarGroups }: {
  db: DatabaseSync; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; values: AppValues; registry: DesktopRegistry; publishChange: (input: { channel: string }) => void; views: ViewStore;
  sidebarGroups: () => readonly AdminNavGroup[];
}, { newId = randomUUID } = {}) {
  const handle = ({ channel, action }: { channel: string; action: (input: unknown) => unknown }) => {
    ipcMain.handle(channel, (event, input: unknown) => {
      assertSender({ event });
      return action(input);
    });
  };
  handle({ channel: APP_DATA_CHANNELS.readDisplay, action: (input) => {
    const legacy = displaySettings.omit({ sidebarOrder: true }).extend({
      locale: displaySettings.shape.locale.default('system'),
      font: displaySettings.shape.font.default(defaultInterfaceFont),
    }).parse(input);
    const missing: [string, unknown][] = [];
    const display = Object.fromEntries(Object.keys(displaySettings.shape).map((key) => {
      const fallback = legacy[key as keyof typeof legacy];
      const value = values.read({ key });
      if (value === undefined && fallback !== undefined) missing.push([key, fallback]);
      return [key, value ?? fallback];
    }));
    if (missing.length) values.setAll({ entries: missing });
    return displaySettings.parse(display);
  } });
  const changed = () => publishChange({ channel: APP_DATA_CHANNELS.changed });
  registerSettings({ registry, values, changed });
  registerExampleCommands({ registry, values, changed });
  handle({ channel: APP_DATA_CHANNELS.changeSidebar, action: registerSidebarCommands({ registry, values, changed, groups: sidebarGroups }) });
  handle({ channel: APP_DATA_CHANNELS.saveDisplay, action: async (input) => { await registry.invoke('settings.set', input, userCall()); } });
  registerSavedCharts({ db, views, changed: () => publishChange({ channel: APP_DATA_CHANNELS.chartsChanged }), newId }, registry).forEach(handle);
}
