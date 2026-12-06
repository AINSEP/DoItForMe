import { createSqliteStickies, stickyTextLimit, type Notes, type StickyBounds, type StickyMetadata } from '@difm/notes';
import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type { stickyPatch } from '../../contracts/stickies.ts';
import { todoTypeId } from '../../contracts/tasks.ts';
import { sqliteClient, sqliteTransaction } from '../sqlite-client.ts';
import { liveRecord, type TrashService } from '../trash/service.ts';
import type { CommandCaller } from '../commands/service.ts';
import type { TaskService } from '../tasks/service.ts';

const firstLine = (text: string) => text.split(/\r?\n/u).find((line) => line.trim())?.trim() ?? '';

type Storage = ReturnType<typeof createSqliteStickies>;
type Get = (id: string) => NonNullable<ReturnType<Storage['get']>>;

function bindEdits({ storage, get, patch, write, notes }: {
  storage: Storage; get: Get; patch: (id: string, next: Partial<StickyMetadata>) => void;
  write: (work: () => void) => void; notes: Notes;
}) {
  const create = ({ text, color }: { text: string; color: StickyMetadata['color'] }) => {
    let id!: string;
    write(() => {
      const order = (storage.list().at(-1)?.order ?? -1) + 1;
      id = notes.create({ title: firstLine(text).slice(0, 160) || 'Untitled sticky', body: text, tags: [], links: [] }).id;
      storage.save(id, { color, order, pinned: false });
    });
    return get(id);
  };
  const update = ({ id, text, revision, color }: z.infer<typeof stickyPatch>) => {
    write(() => {
      get(id);
      if (text !== undefined && revision !== undefined) {
        const { tags, links } = notes.get({ id });
        notes.update({ id, revision, title: firstLine(text).slice(0, 160) || 'Untitled sticky', body: text, tags, links });
      }
      if (color !== undefined) patch(id, { color });
    });
    return get(id);
  };
  const move = ({ id, position }: { id: string; position: number }) => {
    const items = storage.list();
    const index = items.findIndex((note) => note.id === id);
    if (index < 0 || position > items.length) throw new Error('Choose a position on the Stickies board.');
    const [item] = items.splice(index, 1);
    if (!item) throw new Error('This sticky is unavailable.');
    items.splice(position - 1, 0, item);
    write(() => items.forEach(({ id, color, pinned, order, bounds }, next) => {
      if (next !== order) storage.save(id, { color, pinned, bounds, order: next });
    }));
    return get(id);
  };
  return { create, update, move };
}

function bindConversion({ get, notes, tasks, storage, changed }: {
  get: Get; notes: Notes; tasks: TaskService; storage: Storage; changed: () => void;
}) {
  return ({ id }: { id: string }, { actor }: CommandCaller) => {
    const sticky = get(id);
    const title = firstLine(sticky.text);
    if (!title) throw new Error('Write something before converting this sticky.');
    const task = tasks.create({
      actor, input: { typeId: todoTypeId, title: title.slice(0, 120), fields: { notes: sticky.text.slice(0, stickyTextLimit) } },
      record: ({ task }) => {
        const { body, tags, links, revision, title } = notes.get({ id });
        notes.update({ id, body, tags, title, revision, links: links.length < 40 ? [...links, { kind: 'task', id: task.id }] : links });
        storage.save(id, null);
      },
    });
    changed();
    return { id: task.id, noteId: id };
  };
}

export function createStickies({ db, file, notes, tasks, trash, changed, desktopAvailable }: {
  db: DatabaseSync; file: string; notes: Notes; tasks: TaskService; trash: TrashService;
  changed: () => void; desktopAvailable: boolean;
}) {
  const storage = createSqliteStickies({ db: sqliteClient({ db, file }), live: (id) => liveRecord('note', id) });
  const get = (id: string) => {
    const note = storage.get(id);
    if (!note) throw new Error('This sticky is unavailable.');
    return note;
  };
  const write = (work: () => void) => { sqliteTransaction({ db, work }); changed(); };
  const patch = (id: string, next: Partial<StickyMetadata>) => {
    const { color, order, pinned, bounds } = get(id);
    storage.save(id, { color, order, pinned, bounds, ...next });
  };
  const pin = ({ id, pinned, bounds }: { id: string; pinned: boolean; bounds?: StickyBounds }) => {
    if (pinned && !desktopAvailable) throw new Error('Pinning is available in Electron.');
    write(() => patch(id, { pinned, ...(bounds && { bounds }) }));
    return get(id);
  };
  return {
    get, ...bindEdits({ storage, get, patch, write, notes }), pin,
    toTodo: bindConversion({ get, notes, tasks, storage, changed }), desktopAvailable, list: storage.list, pinned: storage.pinned, find: storage.get,
    saveBounds: (id: string, bounds: StickyBounds) => { if (storage.get(id)) patch(id, { bounds }); },
    remove: (id: string, caller: CommandCaller) => { get(id); trash.move('note', [id], caller); },
  };
}

export type Stickies = ReturnType<typeof createStickies>;
