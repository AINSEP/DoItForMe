import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { APP_DATA_CHANNELS, displaySettings } from '../contracts/app-data.ts';
import { z } from 'zod';
import { registerSavedCharts } from './saved-charts.ts';
import type { ViewStore } from './views/store.ts';
import { command, userCall, type DesktopRegistry } from './commands/service.ts';
import { emptyInput, registerAction } from './commands/actions.ts';
import type { AppValues } from './app-values.ts';

function registerSettings({ registry, values, changed }: { registry: DesktopRegistry; values: AppValues; changed: () => void }) {
  const updates = displaySettings.partial().strict();
  const keys = Object.keys(displaySettings.shape);
  const read = (names: string[]) => Object.fromEntries(names.map((key) => [key, values.read({ key })]));
  const saved = () => updates.parse(read(keys));
  registerAction(registry, {
    id: 'settings.get', description: 'Read stored appearance and layout preferences.', risk: 'read',
    input: emptyInput, apply: saved,
  });
  registry.register(command({
    id: 'settings.set', description: 'Set local appearance and layout preferences, including theme and chat history visibility.',
    risk: 'local-reversible', input: updates, output: updates,
    apply: (input) => { values.setAll({ entries: Object.entries(input) }); changed(); return saved(); },
    inverse: (input) => {
      const names = Object.keys(input);
      const previous = read(names);
      return (expected) => () => {
        if (names.some((key) => values.read({ key }) !== expected[key as keyof typeof expected])) throw new Error('These preferences changed.');
        values.restore({ entries: Object.entries(previous) });
        changed();
      };
    },
  }));
}

export function registerAppDataIpc({ db, ipcMain, assertSender, values, registry, publishChange, views }: {
  db: DatabaseSync; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; values: AppValues; registry: DesktopRegistry; publishChange: (input: { channel: string }) => void; views: ViewStore;
}, { newId = randomUUID } = {}) {
  const handle = ({ channel, action }: { channel: string; action: (input: unknown) => unknown }) => {
    ipcMain.handle(channel, (event, input: unknown) => {
      assertSender({ event });
      return action(input);
    });
  };
  handle({ channel: APP_DATA_CHANNELS.readDisplay, action: (input) => {
    const legacy = displaySettings.extend({ locale: displaySettings.shape.locale.default('system') }).parse(input);
    const missing: [string, unknown][] = [];
    const display = Object.fromEntries(Object.entries(legacy).map(([key, fallback]) => {
      const value = values.read({ key });
      if (value === undefined) missing.push([key, fallback]);
      return [key, value ?? fallback];
    }));
    if (missing.length) values.setAll({ entries: missing });
    return displaySettings.parse(display);
  } });
  registerSettings({ registry, values, changed: () => publishChange({ channel: APP_DATA_CHANNELS.changed }) });
  handle({ channel: APP_DATA_CHANNELS.saveDisplay, action: async (input) => { await registry.invoke('settings.set', input, userCall()); } });
  registerSavedCharts({ db, views, changed: () => publishChange({ channel: APP_DATA_CHANNELS.chartsChanged }), newId }, registry).forEach(handle);
}
