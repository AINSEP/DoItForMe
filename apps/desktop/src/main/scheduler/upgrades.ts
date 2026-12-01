import type { DatabaseSync } from 'node:sqlite';
import type { ScheduleInput } from '@difm/scheduler';
import { z } from 'zod';
import type { PluginContributions } from '../../contracts/plugin-contributions.ts';
import { scheduledPromptInput } from '../../contracts/schedules.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { sqliteTransaction } from '../sqlite-client.ts';

type Upgrade = NonNullable<PluginContributions['scheduleUpgrade']>;
type Row = { id: string; input: string; nextAt: number | null };
const inputShape = z.object({ templateId: z.uuid(), prompt: z.string().min(1).max(3000) }).passthrough();

function copySeen({ db, seen, id, source, url, reader }: { db: DatabaseSync; seen: Upgrade['seen']; id: string; source: string; url: string; reader: string }) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(seen.table)) return;
  db.prepare(`INSERT OR IGNORE INTO scheduler_watch_seen
    SELECT ?, ?, ?, CAST("${seen.keyColumn}" AS TEXT) FROM "${seen.table}"
    WHERE "${seen.scheduleColumn}" = ? AND "${seen.sourceColumn}" = ?`).run(id, url, reader, id, source);
}

function upgraded({ db, id, input, pluginId, config }: { db: DatabaseSync; id: string; input: ScheduleInput; pluginId: string; config: Upgrade }) {
  const values = inputShape.parse(input.job.input);
  const source = values[config.sourceField];
  const watch = typeof source === 'string' && source ? {
    url: config.urlTemplate.replace('{value}', encodeURIComponent(source)), reader: `${pluginId}/${config.reader}`,
  } : undefined;
  const job = { kind: 'agent', handler: 'run-prompt', input: scheduledPromptInput.parse({ templateId: values.templateId, prompt: values.prompt, watch }) };
  if (watch && typeof source === 'string') copySeen({ db, seen: config.seen, id, source, ...watch });
  return JSON.stringify({ ...input, enabled: false, job });
}

export function upgradeDesktopSchedules({ db, packages }: { db: DatabaseSync; packages: PluginPackages }) {
  db.exec(`CREATE TABLE IF NOT EXISTS scheduler_input_upgrades (
    id TEXT PRIMARY KEY REFERENCES scheduler_schedules(id), original TEXT NOT NULL, next_at INTEGER
  ) STRICT`);
  const backup = db.prepare('INSERT OR IGNORE INTO scheduler_input_upgrades VALUES (?, ?, ?)');
  const list = db.prepare("SELECT id, input, next_at AS nextAt FROM scheduler_schedules WHERE deleted = 0 AND json_extract(input, '$.job.handler') = ?");
  const update = db.prepare('UPDATE scheduler_schedules SET input = ?, next_at = NULL WHERE id = ?');
  for (const { id: pluginId, bundled, contributions } of packages.list()) {
    const config = contributions?.scheduleUpgrade;
    if (!bundled || !config) continue;
    for (const { id, input, nextAt } of list.all(config.handler) as Row[]) {
      sqliteTransaction({ db, work: () => {
        backup.run(id, input, nextAt);
        update.run(upgraded({ db, id, input: JSON.parse(input) as ScheduleInput, config, pluginId }), id);
      } });
    }
  }
}
