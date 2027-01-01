import type { PublicWeb } from './ports.ts';
import type { TaskPlugins } from '../../core/ports.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { JobContext, JobResult } from '@difm/scheduler';
import type { FeedWatchInput } from '@difm/contracts';
import { bindFeedFallbacks } from './feed-fallbacks.ts';
import { bindFeedHistory, itemText } from './feed-history.ts';
import { bindFeedSource, type FeedItem } from './feed-source.ts';

const searchText = (text: string) => text.normalize('NFKC').toLowerCase();
const postOf = ({ title, url }: FeedItem) => ({ title, url });
function uniqueItems(items: FeedItem[]) {
  const ids = new Set<string>();
  return items.filter(({ id }) => !ids.has(id) && ids.add(id));
}

function keywordFilter(keywords: string[]) {
  const terms = keywords.map(searchText);
  return ({ title, summary }: FeedItem) => !terms.length || terms.some((term) => searchText(title + ' ' + summary).includes(term));
}

export function bindFeedWatch(db: DatabaseSync, packages: TaskPlugins, readWeb: PublicWeb) {
  const read = bindFeedSource(bindFeedFallbacks(packages), readWeb);
  const historyOf = bindFeedHistory(db);
  const prime = async (scheduleId: string, { url, fallbackUrls }: FeedWatchInput, signal: AbortSignal) => {
    if (!historyOf(scheduleId, url).first) return true;
    const { items } = await read({ url, fallbackUrls, signal });
    signal.throwIfAborted();
    const history = historyOf(scheduleId, url);
    if (history.first) history.remember(items);
    return true;
  };
  const run = async ({ input, context }: { input: FeedWatchInput; context: JobContext }): Promise<JobResult> => {
    const { scheduleId, signal, trigger } = context;
    const { url, fallbackUrls, keywords = [], top = 5 } = input;
    const { items } = await read({ url, fallbackUrls, signal });
    context.check();
    const history = historyOf(scheduleId, url);
    const { first } = history;
    const matches = keywordFilter(keywords);
    const unseen = uniqueItems(items).filter((item) => !history.has(item) && matches(item));
    const alerts = first ? (trigger === 'manual' ? unseen.slice(0, top) : []) : unseen;
    const deliveryPosts = alerts.map(postOf);
    const lines = alerts.map(({ title, url }) => url ? title + '\n' + url : title);
    return {
      summary: alerts.length ? 'New posts found.' : first ? 'Watch baseline saved.' : 'No new matching posts.',
      deliveryText: lines.join('\n\n'),
      deliveryPosts,
      commit: () => {
        history.remember(items);
        for (const line of lines) context.record({ text: line });
      },
    };
  };
  /** New and edited posts, for the schedules and prompts that watch a feed without filters. The first check is always silent. */
  const changes = async ({ url, context }: { url: string; context: JobContext }) => {
    const { items } = await read({ url, signal: context.signal });
    context.check();
    const history = historyOf(context.scheduleId, url);
    const current = history.first ? [] : uniqueItems(items);
    const fresh = current.filter((item) => !history.has(item));
    const edited = current.filter((item) => history.has(item) && history.edited(item));
    return {
      items: [...fresh.map(itemText), ...edited.map((item) => 'Updated: ' + itemText(item))],
      posts: [...fresh.map(postOf), ...edited.map(({ title, url }) => ({ title: 'Updated: ' + title, url }))],
      baseline: history.first,
      commit: () => { history.remember(items); history.rememberText(uniqueItems(items)); },
    };
  };
  return { read, run, prime, changes };
}
