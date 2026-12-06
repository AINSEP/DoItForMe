import { StaleInverseError } from '@difm/commands';
import { noteDraft, noteUpdate } from '@difm/notes';
import { z } from 'zod';
import { taskRecord, taskUpdateInput } from '../../contracts/tasks.ts';
import type { TaskService } from '../tasks/service.ts';
import { moveToTrashReview } from '../trash/ipc.ts';
import type { DesktopNotes } from '../notes/service.ts';
import { command, type DesktopRegistry } from './service.ts';

export function registerTaskEdit({ registry, tasks }: { registry: DesktopRegistry; tasks: TaskService }) {
  registry.register(command({
    id: 'task.update', description: 'Update a task, including its status. Fields are merged. Protected statuses require the user.',
    input: taskUpdateInput, output: taskRecord, risk: 'local-reversible',
    apply: (input, { actor }) => tasks.update({ input, actor }),
    inverse: (input, { actor }) => {
      const previous = tasks.detail(input).task;
      return (expected) => () => tasks.restore({ previous, expected, actor });
    },
  }));
}

const fullNote = noteUpdate.extend({ updatedAt: z.number() });
const noteVersion = noteUpdate.pick({ id: true, revision: true });

export function registerNoteEdits({ registry, service }: { registry: DesktopRegistry; service: DesktopNotes }) {
  const { notes, changed, mutate } = service;
  const restored = new Map<string, { from: number; to: number }>();
  const undoRevision = ({ id, revision }: { id: string; revision: number }) => {
    const alias = restored.get(id);
    const expected = alias?.from === revision ? alias.to : revision;
    if (notes.get({ id }).revision !== expected) throw new StaleInverseError('This note changed.');
    return expected;
  };
  const inverse = ({ id }: { id: string }) => {
    const previous = notes.get({ id });
    return ({ revision }: { revision: number }) => () => {
      const expected = undoRevision({ id, revision });
      notes.restore({ note: previous, expected });
      if (restored.size >= 500) restored.delete(restored.keys().next().value!);
      restored.set(id, { from: previous.revision, to: expected + 1 });
      changed();
    };
  };
  registry.register(command({
    id: 'note.update', description: 'Replace the title, Markdown, tags and links of a note. Read the note and its revision first.',
    input: noteUpdate, output: fullNote, risk: 'local-reversible',
    apply: (input) => {
      const saved = mutate({ operation: 'update', ...input });
      if (!saved) throw new Error('Could not save note.');
      return saved;
    },
    inverse,
  }));
  registry.register(command({
    id: 'note.append', description: 'Append Markdown at the current note revision.',
    input: noteVersion.extend({ markdown: z.string().trim().min(1).max(20_000) }),
    output: noteVersion, risk: 'local-reversible', inverse,
    apply: (input) => {
      const { id, revision } = notes.append(input);
      changed();
      return { id, revision };
    },
  }));
  registry.register(command({
    id: 'note.create', description: 'Create a local Markdown note with a title, tags and links.',
    input: noteDraft.extend({ tags: noteDraft.shape.tags.optional(), links: noteDraft.shape.links.optional() }),
    output: fullNote, risk: 'local-reversible', apply: (input) => service.create({ ...input, tags: input.tags ?? [], links: input.links ?? [] }),
    inverse: (_, caller) => (saved) => () => {
      mutate({ operation: 'remove', id: saved.id, revision: undoRevision(saved) }, caller);
      restored.delete(saved.id);
    },
  }));
  registerNoteRemoval({ registry, service });
}

function registerNoteRemoval({ registry, service }: { registry: DesktopRegistry; service: DesktopNotes }) {
  const currentNote = (input: z.output<typeof noteVersion>) => {
    const note = service.notes.get(input);
    if (note.revision !== input.revision) throw new Error('This note changed. Read it again before requesting approval.');
    return note;
  };
  registry.register(command({
    id: 'note.remove', description: 'Move a note at its current revision to Trash after approval in chat.',
    input: noteVersion, output: z.null(), risk: 'destructive',
    revision: (input) => String(currentNote(input).revision),
    approval: (input) => moveToTrashReview('note', currentNote(input).title),
    apply: (input, caller) => { service.mutate({ ...input, operation: 'remove' }, caller); return null; },
  }));
}
