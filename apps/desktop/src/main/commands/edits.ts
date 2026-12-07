import { StaleInverseError } from '@difm/commands';
import { noteDraft, noteUpdate } from '@difm/notes';
import { z } from 'zod';
import { taskIdInput, taskRecord, taskStatus, taskUpdateInput } from '../../contracts/tasks.ts';
import type { TaskService } from '../tasks/service.ts';
import { stickyTrashPreview } from '../stickies/commands.ts';
import { moveToTrashReview } from '../trash/ipc.ts';
import type { DesktopNotes } from '../notes/service.ts';
import { command, type DesktopRegistry } from './service.ts';

export function registerTaskEdit({ registry, tasks }: { registry: DesktopRegistry; tasks: TaskService }) {
  registry.register(command({
    id: 'task.update', description: 'Update a task, including its status. Fields are merged. For a status listed in task.types humanStatuses, use task.confirmStatus for an owner-reviewed status-only change. Submitted must be recorded by the owner in the app.',
    input: taskUpdateInput, output: taskRecord, risk: 'local-reversible',
    apply: (input, { actor }) => tasks.update({ input, actor }),
    inverse: (input, { actor }) => {
      const previous = tasks.detail(input).task;
      return (expected) => () => tasks.restore({ previous, expected, actor });
    },
  }));
  const statusInput = taskIdInput.extend({ status: taskStatus.exclude(['submitted']) });
  const target = (input: z.output<typeof statusInput>, { actor }: { actor: 'agent' | 'user' }) => {
    const type = tasks.typeFor({ ...input, actor });
    const task = tasks.detail(input).task;
    if (!type.humanStatuses.includes(input.status)) throw new Error('Use task.update for a status that does not require owner review.');
    if (task.status === 'submitted' || type.humanStatuses.includes(task.status)) throw new Error('Only the owner can change an already confirmed task in the app.');
    return { task, before: type.statuses[task.status] ?? task.status, after: type.statuses[input.status] ?? input.status };
  };
  registry.register(command({
    id: 'task.confirmStatus', description: 'Ask the owner to confirm a status-only update to a task. Use task.types for status IDs and display names. This never performs an external action or records Submitted.',
    input: statusInput, output: taskRecord, risk: 'external',
    revision: (input, caller) => JSON.stringify(target(input, caller)),
    approval: (input, caller) => {
      const { task, before, after } = target(input, caller);
      return { title: 'Confirm task status?', detail: task.title + '\n' + before + ' → ' + after, confirmLabel: 'Confirm' };
    },
    apply: (input, caller) => {
      target(input, caller);
      return tasks.update({ input, actor: caller.actor, reviewedStatus: true });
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
    id: 'note.remove', description: 'Move a note at its current revision to Trash after approval in chat. Prefer stickies.delete for stickies.',
    input: noteVersion, output: z.null(), risk: 'destructive',
    revision: (input) => String(currentNote(input).revision),
    approval: (input) => {
      const note = currentNote(input);
      return service.stickies?.find(note.id) ? stickyTrashPreview(note) : moveToTrashReview('note', note.title);
    },
    apply: (input, caller) => { service.mutate({ ...input, operation: 'remove' }, caller); return null; },
  }));
}
