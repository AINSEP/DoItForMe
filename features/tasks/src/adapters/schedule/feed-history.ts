import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { FeedItem } from './feed-source.ts';

const seenItems = 'new-feed-items';
const seenText = 'feed-item-text';
/** Written by the schedule editor's feed watches before they shared this reader. Its keys hash the bare item id. */
const earlierFeed = 'feed';
const earlierItems = z.array(z.object({ key: z.string() }));
/** The text of each post at the last check, by item key. */
const lastTexts = z.record(z.string(), z.string());

const keyOf = (value: string) => createHash('sha256').update(value).digest('hex');
// Id only: some feeds give every entry the same link, which would hide later entries.
const itemKey = ({ id }: FeedItem) => keyOf('id:' + id);

export const itemText = ({ title, url, date, summary }: FeedItem) =>
  [...new Set([title, url, date, summary])].filter(Boolean).join('\n').slice(0, 900);
const textKey = (item: FeedItem) => keyOf(itemText(item));

/** The posts each schedule has already seen at each address. */
export function bindFeedHistory(db: DatabaseSync) {
  const snapshot = db.prepare('SELECT snapshot FROM scheduler_watch_snapshot WHERE schedule_id = ? AND url = ? AND format = ?');
  const markBaseline = db.prepare("INSERT OR IGNORE INTO scheduler_watch_snapshot VALUES (?, ?, ?, '[]')");
  const saveTexts = db.prepare(`INSERT INTO scheduler_watch_snapshot VALUES (?, ?, '${seenText}', ?)
    ON CONFLICT (schedule_id, url, format) DO UPDATE SET snapshot = excluded.snapshot`);
  const seen = db.prepare('SELECT 1 FROM scheduler_watch_seen WHERE schedule_id = ? AND url = ? AND reader = ? AND key = ?');
  const markSeen = db.prepare('INSERT OR IGNORE INTO scheduler_watch_seen VALUES (?, ?, ?, ?)');
  return (scheduleId: string, url: string) => {
    const earlier = snapshot.get(scheduleId, url, earlierFeed)?.['snapshot'];
    const earlierKeys = new Set(typeof earlier === 'string' ? earlierItems.parse(JSON.parse(earlier)).map(({ key }) => key) : []);
    const savedTexts = snapshot.get(scheduleId, url, seenText)?.['snapshot'];
    const texts = lastTexts.parse(typeof savedTexts === 'string' ? JSON.parse(savedTexts) : {});
    return {
      first: earlier === undefined && !snapshot.get(scheduleId, url, seenItems),
      has: (item: FeedItem) => earlierKeys.has(keyOf(item.id)) || Boolean(seen.get(scheduleId, url, seenItems, itemKey(item))),
      edited: (item: FeedItem) => (texts[itemKey(item)] ?? textKey(item)) !== textKey(item),
      remember: (items: FeedItem[]) => {
        for (const item of items) markSeen.run(scheduleId, url, seenItems, itemKey(item));
        markBaseline.run(scheduleId, url, seenItems);
      },
      rememberText: (items: FeedItem[]) => {
        saveTexts.run(scheduleId, url, JSON.stringify(Object.fromEntries(items.map((item) => [itemKey(item), textKey(item)]))));
      },
    };
  };
}
