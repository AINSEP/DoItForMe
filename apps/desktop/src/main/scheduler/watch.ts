import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { JobContext } from '@difm/scheduler';
import { z } from 'zod';
import type { watchInput } from '../../contracts/schedules.ts';
import { bindPublicWeb } from '../adapters/public-web.ts';
import type { LocalPluginMcp } from '../plugins/local-mcp.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { sqliteTransaction } from '../sqlite-client.ts';

type Watch = z.output<typeof watchInput>;
const feed = z.object({ items: z.array(z.object({ key: z.string().min(1).max(160), text: z.string().min(1).max(900) })).max(2000) });
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

export function initializeWatchStorage({ db }: { db: DatabaseSync }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS scheduler_watch_latest (
      schedule_id TEXT REFERENCES scheduler_schedules(id), url TEXT, digest TEXT,
      PRIMARY KEY (schedule_id, url)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS scheduler_watch_seen (
      schedule_id TEXT REFERENCES scheduler_schedules(id), url TEXT, reader TEXT, key TEXT,
      PRIMARY KEY (schedule_id, url, reader, key)
    ) STRICT;`);
}

function bindReader({ packages, call }: { packages: PluginPackages; call: LocalPluginMcp }) {
  const list = () => packages.list().flatMap(({ id, enabled, bundled, contributions }) => enabled && bundled
    ? Object.entries(contributions?.feeds ?? {}).map(([key, config]) => ({ ...config, id, key: `${id}/${key}` })) : []);
  const find = ({ reader, url }: Watch) => {
    if (!reader) return;
    const config = list().find(({ key }) => key === reader);
    if (!config) throw new Error('Enable the selected feed reader plugin.');
    if (config.origin !== new URL(url).origin) throw new Error('This feed reader only accepts its declared URL origin.');
    return config;
  };
  return { list: () => list().map(({ key: id, label }) => ({ id, label })), find,
    parse: async ({ config, url, text, signal }: { config: NonNullable<ReturnType<typeof find>>; url: string; text: string; signal: AbortSignal }) =>
      feed.parse(await call({ id: config.id, server: config.server, tool: config.tool, args: { url, text }, signal, maxResultChars: 2_500_000 })).items };
}

function bindSeen({ db }: { db: DatabaseSync }) {
  const saved = db.prepare('SELECT digest FROM scheduler_watch_latest WHERE schedule_id = ? AND url = ?');
  const save = db.prepare(`INSERT INTO scheduler_watch_latest VALUES (?, ?, ?)
    ON CONFLICT (schedule_id, url) DO UPDATE SET digest = excluded.digest`);
  const seen = db.prepare('SELECT 1 FROM scheduler_watch_seen WHERE schedule_id = ? AND url = ? AND reader = ? AND key = ?');
  const insert = db.prepare('INSERT OR IGNORE INTO scheduler_watch_seen VALUES (?, ?, ?, ?)');
  return {
    content: ({ scheduleId, url, text }: { scheduleId: string; url: string; text: string }) => {
      const digest = hash(text);
      const last = saved.get(scheduleId, url)?.['digest'];
      return { items: digest === last ? [] : [text.slice(0, 4500)], commit: () => { save.run(scheduleId, url, digest); } };
    },
    entries: ({ scheduleId, url, config, rows }: { scheduleId: string; url: string; config: string; rows: z.output<typeof feed>['items'] }) => {
      const unseen = [...new Map(rows.map((row) => [row.key, row])).values()]
        .filter(({ key }) => !seen.get(scheduleId, url, config, key)).slice(0, 10);
      const work = () => { for (const { key } of unseen) insert.run(scheduleId, url, config, key); };
      return { items: unseen.map(({ text }) => text),
        commit: () => db.isTransaction ? work() : sqliteTransaction({ db, work }) };
    },
  };
}

export function bindScheduleWatch({ db, ...ports }: { db: DatabaseSync; packages: PluginPackages; call: LocalPluginMcp }) {
  const reader = bindReader(ports);
  const read = bindPublicWeb({});
  const seen = bindSeen({ db });
  return {
    readers: reader.list,
    validate: reader.find,
    read: async ({ input, context }: { input: Watch; context: JobContext }) => {
      const { url } = input;
      const config = reader.find(input);
      const { text } = await read({ url, signal: context.signal, maxBytes: 2_000_000, log: () => {} });
      if (!config) return seen.content({ scheduleId: context.scheduleId, url, text });
      const rows = await reader.parse({ config, url, text, signal: context.signal });
      return seen.entries({ scheduleId: context.scheduleId, url, config: config.key, rows });
    },
  };
}
