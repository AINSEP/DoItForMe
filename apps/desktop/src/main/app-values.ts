import path from 'node:path';
import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { sqliteTransaction } from './sqlite-client.ts';

export function createAppValues({ db }: { db: DatabaseSync }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS navigation (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  `);
  const settings = db.prepare('SELECT value FROM app_settings WHERE key = ?');
  const navigation = db.prepare('SELECT value FROM navigation WHERE key = ?');
  const saveSetting = db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)');
  const saveNavigation = db.prepare('INSERT OR REPLACE INTO navigation (key, value) VALUES (?, ?)');
  const read = ({ key }: { key: string }): unknown => {
    const query = key === 'chatHistoryOpen' ? navigation : settings;
    const row = query.get(key) as { value: string } | undefined;
    return row ? JSON.parse(row.value) : undefined;
  };
  const set = ({ key, value }: { key: string; value: unknown }) => {
    const query = key === 'chatHistoryOpen' ? saveNavigation : saveSetting;
    query.run(key, JSON.stringify(value));
  };
  const removeSetting = db.prepare('DELETE FROM app_settings WHERE key = ?');
  const removeNavigation = db.prepare('DELETE FROM navigation WHERE key = ?');
  const restore = ({ entries }: { entries: [string, unknown][] }) => sqliteTransaction({ db, work: () => {
    for (const [key, value] of entries) {
      if (value === undefined) (key === 'chatHistoryOpen' ? removeNavigation : removeSetting).run(key);
      else set({ key, value });
    }
  } });
  return { read, set, restore, setAll: ({ entries }: { entries: [string, unknown][] }) => {
    sqliteTransaction({ db, work: () => { for (const [key, value] of entries) set({ key, value }); } });
  } };
}
export type AppValues = ReturnType<typeof createAppValues>;

export function readLegacySetting({ values, userData, key }: { values: AppValues; userData: string; key: 'agent-selection' | 'agent-inventory' }) {
  const current = values.read({ key });
  if (current !== undefined) return current;
  try {
    const value: unknown = JSON.parse(readFileSync(path.join(userData, 'chats', key + '.json'), 'utf8'));
    values.set({ key, value });
    return value;
  } catch {
    return null;
  }
}
