import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { APP_DATA_CHANNELS, displaySettings } from '../contracts/app-data.ts';
import { pieChartSurface } from '../contracts/chat-chart.ts';
import type { AppValues } from './app-values.ts';

export function registerAppDataIpc({ db, ipcMain, assertSender, values }: {
  db: DatabaseSync; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; values: AppValues;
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
  handle({ channel: APP_DATA_CHANNELS.saveDisplay, action: (input) => {
    const value = displaySettings.partial().strict().parse(input);
    values.setAll({ entries: Object.entries(value) });
  } });
  handle({ channel: APP_DATA_CHANNELS.saveChart, action: (input) => {
    const spec = JSON.stringify(pieChartSurface.parse(input));
    const stored = find.get(spec) as { id: string } | undefined;
    if (stored) return stored;
    const id = newId();
    insert.run(id, spec);
    return { id };
  } });
  handle({ channel: APP_DATA_CHANNELS.listCharts, action: () =>
    (list.all() as { id: string; spec: string }[]).map(({ id, spec }) => ({ id, spec: pieChartSurface.parse(JSON.parse(spec)) })) });
}
