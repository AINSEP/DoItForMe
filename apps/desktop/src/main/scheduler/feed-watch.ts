import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { JobContext, JobResult } from '@difm/scheduler';
import type { FeedWatchInput } from '../../contracts/watches.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { bindFeedFallbacks } from './feed-fallbacks.ts';
import type { PublicWeb } from '../adapters/public-web.ts';
import { bindFeedSource } from './feed-source.ts';

const state = 'new-feed-items';
const keyOf = (value: string) => createHash('sha256').update(value).digest('hex');
const searchText = (text: string) => text.normalize('NFKC').toLowerCase();

export function bindFeedWatch(db: DatabaseSync, packages: PluginPackages, readWeb?: PublicWeb) {
  const read = bindFeedSource(bindFeedFallbacks(packages), readWeb);
  const baseline = db.prepare('SELECT 1 FROM scheduler_watch_snapshot WHERE schedule_id = ? AND url = ? AND format = ?');
  const markBaseline = db.prepare("INSERT OR IGNORE INTO scheduler_watch_snapshot VALUES (?, ?, ?, '[]')");
  const seen = db.prepare('SELECT 1 FROM scheduler_watch_seen WHERE schedule_id = ? AND url = ? AND reader = ? AND key = ?');
  const markSeen = db.prepare('INSERT OR IGNORE INTO scheduler_watch_seen VALUES (?, ?, ?, ?)');
  const remember = (scheduleId: string, url: string, keys: Iterable<string>) => {
    for (const key of keys) markSeen.run(scheduleId, url, state, key);
    markBaseline.run(scheduleId, url, state);
  };
  const prime = async (scheduleId: string, { url, fallbackUrls }: FeedWatchInput, signal: AbortSignal) => {
    if (baseline.get(scheduleId, url, state)) return true;
    const { items } = await read({ url, fallbackUrls, signal });
    signal.throwIfAborted();
    if (!baseline.get(scheduleId, url, state)) remember(scheduleId, url, items.map(({ id }) => keyOf('id:' + id)));
    return true;
  };
  const run = async ({ input, context }: { input: FeedWatchInput; context: JobContext }): Promise<JobResult> => {
    const { scheduleId, signal, trigger } = context;
    const { url, fallbackUrls, keywords = [], top = 5 } = input;
    const { items } = await read({ url, fallbackUrls, signal });
    context.check();
    const first = !baseline.get(scheduleId, url, state);
    const current = new Set<string>();
    const terms = keywords.map(searchText);
    const unseen = items.filter((item) => {
      // Id only: some feeds give every entry the same link, which would hide later entries.
      const key = keyOf('id:' + item.id);
      const alreadySeen = current.has(key) || seen.get(scheduleId, url, state, key);
      current.add(key);
      return !alreadySeen && (!terms.length || terms.some((term) => searchText(item.title + ' ' + item.summary).includes(term)));
    });
    const alerts = first ? (trigger === 'manual' ? unseen.slice(0, top) : []) : unseen;
    const deliveryPosts = alerts.map(({ title, url }) => ({ title, url }));
    const lines = alerts.map(({ title, url }) => url ? title + '\n' + url : title);
    return {
      summary: alerts.length ? 'New posts found.' : first ? 'Watch baseline saved.' : 'No new matching posts.',
      deliveryText: lines.join('\n\n'),
      deliveryPosts,
      commit: () => {
        remember(scheduleId, url, current);
        for (const line of lines) context.record({ text: line });
      },
    };
  };
  return { read, run, prime };
}
