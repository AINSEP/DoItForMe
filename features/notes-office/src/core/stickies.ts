import type { z } from 'zod';
import { CommandRefusal } from '@difm/commands';
import { stickyTextLimit, todoTypeId, type StickyBounds, type StickyMetadata, type StickyNote, type stickyPatch } from '@difm/contracts';
import type { Notes } from './notes.js';

type Actor = { actor: 'agent' | 'user' | 'system'; turn?: string; operationId?: string };
type CreateTask = (input: {
  actor: 'agent' | 'user';
  input: { typeId: string; title: string; fields: { notes: string } };
  record: (input: { task: { id: string } }) => void;
}) => { id: string };
type Storage = {
  get(id: string): StickyNote | undefined;
  list(query?: string): StickyNote[];
  pinned(): StickyNote[];
  save(id: string, data: StickyMetadata | null): void;
};

const firstLine = (text: string) => text.split(/\r?\n/u).find((line) => line.trim())?.trim() ?? '';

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

function bindConversion({ get, notes, createTask, storage, changed }: {
  get: Get; notes: Notes; createTask: CreateTask; storage: Storage; changed: () => void;
}) {
  return ({ id }: { id: string }, { actor }: Pick<Actor, 'actor'> & { actor: 'agent' | 'user' }) => {
    const sticky = get(id);
    const title = firstLine(sticky.text);
    if (!title) throw new Error('Write something before converting this sticky.');
    const task = createTask({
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

export function createStickies({ storage, transaction, notes, createTask, moveToTrash, changed, desktopAvailable }: {
  storage: Storage; transaction: (input: { work: () => void }) => void; notes: Notes; createTask: CreateTask;
  moveToTrash: (id: string, caller: Actor) => void; changed: () => void; desktopAvailable: boolean;
}) {
  const get = (id: string) => {
    const note = storage.get(id);
    if (!note) throw new Error('This sticky is unavailable.');
    return note;
  };
  const write = (work: () => void) => { transaction({ work }); changed(); };
  const patch = (id: string, next: Partial<StickyMetadata>) => {
    const { color, order, pinned, bounds } = get(id);
    storage.save(id, { color, order, pinned, bounds, ...next });
  };
  const pin = ({ id, pinned, bounds }: { id: string; pinned: boolean; bounds?: StickyBounds }) => {
    if (pinned && !desktopAvailable) throw new CommandRefusal('UNAVAILABLE');
    write(() => patch(id, { pinned, ...(bounds && { bounds }) }));
    return get(id);
  };
  return {
    get, ...bindEdits({ storage, get, patch, write, notes }), pin,
    toTodo: bindConversion({ get, notes, createTask, storage, changed }), desktopAvailable, list: storage.list, pinned: storage.pinned, find: storage.get,
    saveBounds: (id: string, bounds: StickyBounds) => { if (storage.get(id)) patch(id, { bounds }); },
    remove: (id: string, caller: Actor) => { get(id); moveToTrash(id, caller); },
  };
}

export type Stickies = ReturnType<typeof createStickies>;
