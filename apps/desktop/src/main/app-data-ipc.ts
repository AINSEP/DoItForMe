import { randomUUID } from 'node:crypto';
import { revisionBinding, StaleInverseError } from '@difm/commands';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { APP_DATA_CHANNELS, defaultInterfaceFont, displaySettings, displayUpdates, type DisplayUpdates } from '../contracts/app-data.ts';
import { z } from 'zod';
import { cliAccessNote, cliAccessRows, hasCliAccess, type CliAccess } from '@difm/contracts';
import { registerSavedCharts } from './saved-charts.ts';
import type { ViewStore } from './composition/bridges/views-storage.ts';
import { command, userCall, type DesktopRegistry } from './commands/service.ts';
import { emptyInput, jsonOutput } from './commands/actions.ts';
import type { AppValues } from './app-values.ts';
import { registerSidebarCommands } from './commands/sidebar.ts';
import { registerExampleCommands } from './commands/examples.ts';
import { versionedSidebarOrder } from '../contracts/sidebar.ts';

/** Per-key maps merge into the saved map, so one change never drops the others. */
const mergedKeys = ['sidebarItems', 'sidebarSections', 'examplesShown', 'cliAccess'] as const;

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

/** Changes to these decide what the AI may reach, so a person approves them and undo never puts them back. */
const permissionKeys = ['aiErrorDetails', 'cliAccess'] as const;
const changesPermission = (input: DisplayUpdates) => permissionKeys.some((key) => input[key] !== undefined);

function errorDetailsApproval(on: boolean) {
  return { title: 'AI access to recent error details',
    detail: on ? 'Let the AI read recent error details' : 'Stop the AI from reading recent error details',
    confirmLabel: on ? 'Allow access' : 'Turn off access' };
}

function cliAccessApproval(changes: CliAccess) {
  const named = (on: boolean) => cliAccessRows.filter(({ key }) => changes[key] === on).map(({ label }) => label).join(', ');
  const [added, removed] = [named(true), named(false)];
  return { title: 'Full CLI access in chat',
    detail: [added && `Turn on: ${added}.`, removed && `Turn off: ${removed}.`, hasCliAccess(changes) && cliAccessNote].filter(Boolean).join(' '),
    confirmLabel: hasCliAccess(changes) ? 'Allow access' : 'Turn off access' };
}

function permissionApproval({ aiErrorDetails, cliAccess }: DisplayUpdates) {
  if (!cliAccess) return errorDetailsApproval(Boolean(aiErrorDetails));
  const cli = cliAccessApproval(cliAccess);
  if (aiErrorDetails === undefined) return cli;
  // One card covers both, so it says "Turn off" only when neither change adds access.
  return { ...cli, detail: `${cli.detail} ${errorDetailsApproval(aiErrorDetails).detail}.`,
    confirmLabel: aiErrorDetails ? 'Allow access' : cli.confirmLabel };
}

export function registerSettings({ registry, values, changed }: { registry: DesktopRegistry; values: AppValues; changed: () => void }) {
  const storedSettings = displaySettings.partial();
  // Reads migrate an old sidebar order; what the command reports is always the versioned one.
  const reportedSettings = displaySettings.extend({ sidebarOrder: versionedSidebarOrder.optional() }).partial();
  const keys = Object.keys(displaySettings.shape);
  const read = (names: string[]) => Object.fromEntries(names.map((key) => [key, values.read({ key })]));
  const saved = () => {
    const stored = storedSettings.parse(read(keys));
    return reportedSettings.parse({ ...stored, aiErrorDetails: stored.aiErrorDetails ?? true, stopOnExit: stored.stopOnExit ?? false });
  };
  registry.register(command({ output: jsonOutput,
    id: 'settings.get', description: 'Read saved app display, appearance, navigation, and privacy preferences.\nUse when: checking the user\'s saved locale, theme, interface font, sidebar overrides, folderTreeWidth, agentPlugins mode, aiErrorDetails setting, cliAccess (Full CLI access switches for chat), or stopOnExit (stop the AI when the person closes the assistant or app window).\nDon\'t use when: inspecting the effective layout or active route/tab of the current page — use get_page_context instead; checking local API/MCP lock mode — use settings.local_access.get instead; changing preferences — use settings.set instead.\nArguments: none; pass an empty object {}.\nReturns: object of saved display settings including locale, theme, font, wrapTabs, hideAssistantButton, chatHistoryOpen, agentPlugins, sidebarCollapsed, sidebarFilesPinned, folderTreeWidth, sidebarOrder, sidebarSections, sidebarItems, examplesShown, aiErrorDetails (defaults to true), stopOnExit (defaults to false), cliAccess (an absent switch is on), chatDoneLine and chatThinking (default to true when unset), and chatToolCalls (defaults to "collapsed" when unset).\nSide effects: none (read-only); does NOT alter stored preferences.\nFails when: unexpected fields are supplied (INPUT).\nKeywords: get app settings, read preferences, check theme and language, stop on close. Examples: "What theme and language are currently set?"; "Check whether AI error details access is enabled"; "Will the AI stop when I close the app?".', risk: 'read',
    input: emptyInput, apply: saved, background: true,
  }));
  registry.register(command({
    id: 'settings.set', description: 'Update one or more app display, sidebar layout, guidance, or error-privacy preferences.\nUse when: the user asks to change app language (locale), theme, interface font, tab wrapping, assistant launcher visibility, the chat conversation list, Agent Plugin guidance mode, sidebar collapse/pin/width/visibility, AI access to recent error details, Full CLI access for chat, or whether closing the chat stops the AI.\nDon\'t use when: only reading saved preferences — use settings.get instead; reordering sidebar sections or items — use sidebar.move instead; showing or hiding page examples — use examples.show instead; changing local API lock mode — use settings.local_access.set instead.\nArguments: partial DisplayUpdates object; supports locale, theme, font ("inter" or "geist"), wrapTabs, hideAssistantButton, chatHistoryOpen, agentPlugins ("auto", "ask", or "off"), sidebarCollapsed (boolean), sidebarFilesPinned (boolean for Folders/Media/Library/Viewer), folderTreeWidth (224-520 px), sidebarSections/sidebarItems (keyed maps merged into existing maps), examplesShown, aiErrorDetails (boolean; requires owner approval), cliAccess (booleans shell, fileWrite, userMcp, subagents, userSettings, web, workflows, loginEnvironment; merged into the saved switches; on by default; requires owner approval; applies to every Claude Code or Codex run, including scheduled, messaging, phone and task runs), and stopOnExit (boolean, off by default: stop the AI when the person closes the assistant or app window). Also supports chatDoneLine and chatThinking (booleans), and chatToolCalls ("show", "collapsed", or "hidden"). Unspecified fields stay unchanged.\nReturns: updated saved settings object (including versioned sidebarOrder and aiErrorDetails).\nSide effects: saves updated preferences to app values and emits APP_DATA_CHANNELS.changed (undoable except aiErrorDetails and cliAccess, which require explicit owner approval via agentNeedsPerson); does NOT delete unrelated map keys.\nFails when: any field violates displayUpdates schema or folderTreeWidth is outside 224-520 (INPUT), approval for aiErrorDetails or cliAccess is declined/cancelled (CommandApprovalError), either changed before apply (CHANGED), or an undo is in progress (BUSY).\nKeywords: change app settings, switch theme or language, resize sidebar, stop on close, full CLI access, terminal access. Examples: "Switch the app to dark mode"; "Change the interface language to Spanish"; "Stop the AI when I close the app".',
    risk: 'local-reversible', input: displayUpdates, output: reportedSettings, background: true,
    agentNeedsPerson: changesPermission,
    approvalBinding: revisionBinding('2', 'settings.set', displayUpdates, () => permissionKeys.map((id) => ({ kind: 'setting', id, version: JSON.stringify(saved()[id] ?? {}) }))),
    approval: permissionApproval,
    apply: (input) => { applyDisplayUpdates(values, input); changed(); return saved(); },
    inverse: (input) => {
      // Undo must not change this permission without a fresh approval.
      if (changesPermission(input)) return () => undefined;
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
    return { ...shown, stopOnExit: shown.stopOnExit ?? false };
  } });
  const changed = () => publishChange({ channel: APP_DATA_CHANNELS.changed });
  registerSettings({ registry, values, changed });
  registerExampleCommands({ registry, values, changed });
  handle({ channel: APP_DATA_CHANNELS.changeSidebar, action: registerSidebarCommands({ registry, values, changed, groups: sidebarGroups }) });
  handle({ channel: APP_DATA_CHANNELS.saveDisplay, action: async (input) => { await registry.invoke('settings.set', input, userCall()); } });
  registerSavedCharts({ db, views, changed: () => publishChange({ channel: APP_DATA_CHANNELS.chartsChanged }), newId }, registry).forEach(handle);
}
