import type { DatabaseSync } from 'node:sqlite';
import type { EventLink } from '../../core/event-links/types.ts';

export type SavedEventLink = EventLink & { revision: number };
type Config = Omit<EventLink, 'id' | 'paused'>;
type LinkRow = Pick<SavedEventLink, 'id' | 'revision'> & { paused: number; config: string };

function decode(row: LinkRow): SavedEventLink {
  const config = JSON.parse(row.config) as Config;
  return { ...config, id: row.id, revision: row.revision, paused: row.paused === 1 };
}

export function bindEventLinks(db: DatabaseSync) {
  const read = db.prepare('SELECT id, paused, revision, config FROM task_event_links WHERE id = ?');
  const list = db.prepare('SELECT id, paused, revision, config FROM task_event_links ORDER BY rowid');
  const any = db.prepare('SELECT 1 FROM task_event_links LIMIT 1');
  const insert = db.prepare('INSERT INTO task_event_links (id, paused, config) VALUES (?, 0, ?)');
  const remove = db.prepare('DELETE FROM task_event_links WHERE id = ? AND revision = ?');
  const update = db.prepare('UPDATE task_event_links SET paused = ?, revision = revision + 1 WHERE id = ? AND revision = ?');
  return {
    findLink: (id: string) => {
      const row = read.get(id) as LinkRow | undefined;
      return row && decode(row);
    },
    any: () => Boolean(any.get()),
    list: () => (list.all() as LinkRow[]).map(decode),
    add: (id: string, config: Config) => { insert.run(id, JSON.stringify(config)); },
    remove: (link: SavedEventLink) => remove.run(link.id, link.revision).changes === 1,
    setPaused: (link: SavedEventLink, paused: boolean) => update.run(Number(paused), link.id, link.revision).changes === 1,
  };
}
