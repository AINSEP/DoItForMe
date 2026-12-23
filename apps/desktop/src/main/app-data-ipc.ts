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

/** What an unset agent behavior switch reads as. Nothing is written, so an unset one follows the default. */
const switchDefaults = ({ stopOnExit = false, multipleAgents = true }: { stopOnExit?: boolean; multipleAgents?: boolean }) =>
  ({ stopOnExit, multipleAgents });

export function registerSettings({ registry, values, changed }: { registry: DesktopRegistry; values: AppValues; changed: () => void }) {
  const storedSettings = displaySettings.partial();
  // Reads migrate an old sidebar order; what the command reports is always the versioned one.
  const reportedSettings = displaySettings.extend({ sidebarOrder: versionedSidebarOrder.optional() }).partial();
  const keys = Object.keys(displaySettings.shape);
  const read = (names: string[]) => Object.fromEntries(names.map((key) => [key, values.read({ key })]));
  const saved = () => {
    const stored = storedSettings.parse(read(keys));
    return reportedSettings.parse({ ...stored, aiErrorDetails: stored.aiErrorDetails ?? true, ...switchDefaults(stored) });
  };
  registry.register(command({ output: jsonOutput,
    id: 'settings.get', description: 'Read saved app display, appearance, navigation, and privacy preferences.\nUse when: checking the user\'s saved locale, theme, interface font, sidebar overrides, folderTreeWidth, agentPlugins mode, aiErrorDetails setting, stopOnExit (stop the AI when I close the chat), or multipleAgents (use multiple agents).\nDon\'t use when: inspecting the effective layout or active route/tab of the current page — use get_page_context instead; checking local API/MCP lock mode — use settings.local_access.get instead; changing preferences — use settings.set instead.\nArguments: none; pass an empty object {}.\nReturns: object of saved display settings including locale, theme, font, tabWrapping, chatHistory, agentPlugins, sidebarCollapsed, sidebarFilesPinned, folderTreeWidth, sidebarOrder, sidebarSections, sidebarItems, examplesShown, aiErrorDetails (defaults to true), stopOnExit (defaults to false), and multipleAgents (defaults to true; saved only, nothing acts on it yet).\nSide effects: none (read-only); does NOT alter stored preferences.\nFails when: unexpected fields are supplied (INPUT).\nKeywords: get app settings, read preferences, check theme and language, use multiple agents, stop on close. Example requests: "What theme and language are currently set?"; "Check whether AI error details access is enabled"; "Is the use multiple agents setting on?".', risk: 'read',
    input: emptyInput, apply: saved, background: true,
  }));
  registry.register(command({
    id: 'settings.set', description: 'Update one or more app display, sidebar layout, guidance, or error-privacy preferences.\nUse when: the user asks to change app language (locale), theme, interface font, tab wrapping, chat history, Agent Plugin guidance mode, sidebar collapse/pin/width/visibility, AI access to recent error details, or whether closing the chat stops the AI.\nDon\'t use when: only reading saved preferences — use settings.get instead; reordering sidebar sections or items — use sidebar.move instead; showing or hiding page examples — use examples.show instead; changing local API lock mode — use settings.local_access.set instead.\nArguments: partial DisplayUpdates object; supports locale, theme, font ("inter" or "geist"), tabWrapping, chatHistory, agentPlugins ("auto", "ask", or "off"), sidebarCollapsed (boolean), sidebarFilesPinned (boolean for Folders/Media/Library/Viewer), folderTreeWidth (224-520 px), sidebarSections/sidebarItems (keyed maps merged into existing maps), examplesShown, aiErrorDetails (boolean; requires owner approval), and stopOnExit (boolean, off by default: stop the AI when I close the chat; applies when the person closes it, not when the assistant does). Unspecified fields stay unchanged.\nReturns: updated saved settings object (including versioned sidebarOrder and aiErrorDetails).\nSide effects: saves updated preferences to app values and emits APP_DATA_CHANNELS.changed (undoable except aiErrorDetails, which requires explicit owner approval via agentNeedsPerson); does NOT delete unrelated map keys.\nFails when: any field violates displayUpdates schema or folderTreeWidth is outside 224-520 (INPUT), approval for aiErrorDetails is declined/cancelled (CommandApprovalError), aiErrorDetails changed before apply (CHANGED), or an undo is in progress (BUSY).\nKeywords: change app settings, switch theme or language, resize sidebar, stop on close. Example requests: "Switch the app to dark mode"; "Change the interface language to Spanish"; "Change the setting so you stop the AI when I close the chat".',
    risk: 'local-reversible', input: displayUpdates, output: reportedSettings, background: true,
    // multipleAgents is saved through this command but not offered to the assistant until something acts on it.
    inputSchema: z.toJSONSchema(displayUpdates.omit({ multipleAgents: true }), { io: 'input' }),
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
    const shown = displaySettings.parse(display);
    return { ...shown, ...switchDefaults(shown) };
  } });
  const changed = () => publishChange({ channel: APP_DATA_CHANNELS.changed });
  registerSettings({ registry, values, changed });
  registerExampleCommands({ registry, values, changed });
  handle({ channel: APP_DATA_CHANNELS.changeSidebar, action: registerSidebarCommands({ registry, values, changed, groups: sidebarGroups }) });
  handle({ channel: APP_DATA_CHANNELS.saveDisplay, action: async (input) => { await registry.invoke('settings.set', input, userCall()); } });
  registerSavedCharts({ db, views, changed: () => publishChange({ channel: APP_DATA_CHANNELS.chartsChanged }), newId }, registry).forEach(handle);
}
