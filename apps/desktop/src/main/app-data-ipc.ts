import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { APP_DATA_CHANNELS, displaySettings } from '../contracts/app-data.ts';
import { z } from 'zod';
import { pieChartComponentId, pieChartSurface } from '../contracts/chat-chart.ts';
import { command, userCall, type DesktopRegistry } from './commands/service.ts';
import { emptyInput, registerAction } from './commands/actions.ts';
import type { AppValues } from './app-values.ts';

const chartInput = z.strictObject({ components: z.tuple([z.strictObject({
  id: z.literal('root'), component: z.literal(pieChartComponentId),
  title: z.string().max(120).optional(),
  data: z.array(z.strictObject({ name: z.string().min(1).max(80), value: z.number().nonnegative() })).min(1).max(24),
})]) });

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

export function registerAppDataIpc({ db, ipcMain, assertSender, values, registry, changed }: {
  db: DatabaseSync; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; values: AppValues; registry: DesktopRegistry; changed: () => void;
}, { newId = randomUUID } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS saved_visualizations (
    id TEXT PRIMARY KEY, spec TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch())
  ) STRICT`);
  const insert = db.prepare('INSERT OR IGNORE INTO saved_visualizations (id, spec) VALUES (?, ?)');
  const find = db.prepare('SELECT id FROM saved_visualizations WHERE spec = ?');
  const list = db.prepare('SELECT id, spec FROM saved_visualizations ORDER BY rowid DESC');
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
  registerSettings({ registry, values, changed });
  handle({ channel: APP_DATA_CHANNELS.saveDisplay, action: async (input) => { await registry.invoke('settings.set', input, userCall()); } });
  const save = registerAction(registry, {
    id: 'visualization.save', description: 'Save a pie chart to Playground.', input: chartInput, risk: 'local-reversible',
    apply: (input) => {
      const spec = JSON.stringify(pieChartSurface.parse(input));
      const stored = find.get(spec) as { id: string } | undefined;
      if (stored) return stored;
      const id = newId();
      insert.run(id, spec);
      return { id };
    },
  });
  const charts = registerAction(registry, {
    id: 'visualization.list', description: 'List saved Playground visualizations.', input: emptyInput, risk: 'read',
    apply: () => (list.all() as { id: string; spec: string }[]).map(({ id, spec }) => ({ id, spec: pieChartSurface.parse(JSON.parse(spec)) })),
  });
  handle({ channel: APP_DATA_CHANNELS.saveChart, action: (input) => save(pieChartSurface.parse(input)) });
  handle({ channel: APP_DATA_CHANNELS.listCharts, action: () => charts({}) });
}
