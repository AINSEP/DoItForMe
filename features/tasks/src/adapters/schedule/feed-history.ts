import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { FeedItem } from './feed-source.ts';

const seenItems = 'new-feed-items';
const seenText = 'feed-item-text';
/** Written by the schedule editor's feed watches before they shared this reader. Its keys hash the bare item id. */
const earlierFeed = 'feed';
const earlierItems = z.array(z.object({ key: z.string() }));

const keyOf = (value: string) => createHash('sha256').update(value).digest('hex');
// Id only: some feeds give every entry the same link, which would hide later entries.
const itemKey = ({ id }: FeedItem) => keyOf('id:' + id);

export const itemText = ({ title, url, date, summary }: FeedItem) =>
  [...new Set([title, url, date, summary])].filter(Boolean).join('\n').slice(0, 900);
const textKey = (item: FeedItem) => keyOf(item.id + '\n' + itemText(item));

/** The posts each schedule has already seen at each address. */
export function bindFeedHistory(db: DatabaseSync) {
  const snapshot = db.prepare('SELECT snapshot FROM scheduler_watch_snapshot WHERE schedule_id = ? AND url = ? AND format = ?');
  const markBaseline = db.prepare("INSERT OR IGNORE INTO scheduler_watch_snapshot VALUES (?, ?, ?, '[]')");
  const seen = db.prepare('SELECT 1 FROM scheduler_watch_seen WHERE schedule_id = ? AND url = ? AND reader = ? AND key = ?');
  const markSeen = db.prepare('INSERT OR IGNORE INTO scheduler_watch_seen VALUES (?, ?, ?, ?)');
  return (scheduleId: string, url: string) => {
    const earlier = snapshot.get(scheduleId, url, earlierFeed)?.['snapshot'];
    const earlierKeys = new Set(typeof earlier === 'string' ? earlierItems.parse(JSON.parse(earlier)).map(({ key }) => key) : []);
    const tracksText = Boolean(snapshot.get(scheduleId, url, seenText));
    const remember = (kind: string, keys: string[]) => {
      for (const key of keys) markSeen.run(scheduleId, url, kind, key);
      markBaseline.run(scheduleId, url, kind);
    };
    return {
      first: earlier === undefined && !snapshot.get(scheduleId, url, seenItems),
      has: (item: FeedItem) => earlierKeys.has(keyOf(item.id)) || Boolean(seen.get(scheduleId, url, seenItems, itemKey(item))),
      edited: (item: FeedItem) => tracksText && !seen.get(scheduleId, url, seenText, textKey(item)),
      remember: (items: FeedItem[]) => remember(seenItems, items.map(itemKey)),
      rememberText: (items: FeedItem[]) => remember(seenText, items.map(textKey)),
    };
  };
}
