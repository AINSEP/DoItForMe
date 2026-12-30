import { noteBody, noteDraft, noteLinkLimit, noteUpdate, stickyTextLimit, todoTypeId, type StickyNote } from '@difm/contracts';
import { CommandRefusal } from '@difm/commands';
import { createNotes, type NoteStorage } from '@jini-ai/office/notes';
import { createStickies as createJiniStickies } from '@jini-ai/office/stickies';
import { OfficeError } from '@jini-ai/office/storage';
import type { Notes, Stickies } from '../core/notes-ports.js';

const pageSize = 50;

/** Jini searches every word typed; searches here have always used the first twelve. */
function searchWords(query: string) {
  const words = query.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return words.length > 12 ? words.slice(0, 12).join(' ') : query;
}

/** Jini's notes, with this app's field and result limits, which Jini leaves to its host. */
export function createLimitedNotes(ports: { storage: NoteStorage; now: () => number; newId: () => string }): Notes {
  const notes = createNotes(ports);
  const find = ({ query }: { query: string }) => {
    const matches = notes.find({ query: searchWords(query) }).notes;
    return { notes: matches.slice(0, pageSize), truncated: matches.length > pageSize };
  };
  const create = (input: Parameters<Notes['create']>[0]) => notes.create(noteDraft.parse(input));
  const update = (input: Parameters<Notes['update']>[0]) => notes.update(noteUpdate.parse(input));
  return {
    get: notes.get, find, create, update, restore: notes.restore, remove: notes.remove,
    backlinks: (link) => notes.backlinks(link).slice(0, pageSize),
    append: (input) => {
      const note = notes.get(input);
      // A stale revision is Jini's to refuse; only a current one can grow past the limit.
      if (note.revision === input.revision) noteBody.parse([note.body, input.markdown].filter(Boolean).join('\n\n'));
      return notes.append(input);
    },
  };
}

type JiniPorts = Parameters<typeof createJiniStickies>[0];
type CreateTask = (input: {
  actor: 'agent' | 'user';
  input: { typeId: string; title: string; fields: { notes: string } };
  record: (input: { task: { id: string } }) => void;
}) => { id: string };

/** A missing window host was a refusal here before Jini; its other errors keep their own texts. */
function refusing<Input, Output>(run: (input: Input) => Output) {
  return (input: Input) => {
    try { return run(input); }
    catch (error) {
      if (error instanceof OfficeError && error.code === 'missing-capability') throw new CommandRefusal('UNAVAILABLE', undefined, { cause: error });
      throw error;
    }
  };
}

export function createStickies({ notes, createTask, ...ports }: Omit<JiniPorts, 'createTask' | 'windows' | 'notes'> & {
  notes: Notes; createTask: CreateTask;
}): Stickies {
  // Jini's sticky logic only reads and updates notes; its type names every method of its own.
  const stickyNotes = { get: notes.get, create: notes.create,
    // Conversion appends the task link. A note already at the link limit keeps the links it has.
    update: (input: Parameters<Notes['update']>[0]) => notes.update({ ...input, links: input.links.slice(0, noteLinkLimit) }) };
  const stickies = createJiniStickies({ ...ports, notes: stickyNotes as JiniPorts['notes'],
    createTask: ({ actor, input, record }) => createTask({ actor, record,
      input: { typeId: todoTypeId, title: input.title, fields: { notes: input.fields.notes.slice(0, stickyTextLimit) } } }),
  });
  return { ...stickies, pin: refusing(stickies.pin), list: (query = '') => stickies.list(searchWords(query)) };
}
