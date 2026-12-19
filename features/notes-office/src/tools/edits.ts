import { revisionBinding, CommandRefusal } from '@difm/commands';
import { stickyTrashPreview } from './stickies.js';
import { defineCommand, StaleInverseError, type ApprovalPreview, type Caller, type Command } from '@difm/commands';
import { noteDraft, noteUpdate } from '@difm/contracts';
import { z } from 'zod';
import type { DesktopNotes } from '../core/service.js';

const fullNote = noteUpdate.extend({ updatedAt: z.number() });
const noteVersion = noteUpdate.pick({ id: true, revision: true });

type Ports = { service: DesktopNotes; isSticky?: (id: string) => boolean; reviewTrash: (name: string) => ApprovalPreview };

export function noteEdits<C extends Caller>({ service, reviewTrash, isSticky }: Ports): Command<C>[] {
  const command = defineCommand<C>();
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
  return [command({
    id: 'note.update', description: 'Replace the title, Markdown, tags and links of a note. Read the note and its revision first.',
    input: noteUpdate, output: fullNote, risk: 'local-reversible',
    apply: (input) => {
      const saved = mutate({ operation: 'update', ...input });
      if (!saved) throw new Error('Could not save note.');
      return saved;
    },
    inverse,
  }), command({
    id: 'note.append', description: 'Append Markdown at the current note revision. Use the ID and revision from note.get.',
    example: { id: '00000000-0000-4000-8000-000000000001', revision: 1, markdown: 'Follow-up notes' },
    input: noteVersion.extend({ markdown: z.string().trim().min(1).max(20_000) }),
    output: noteVersion, risk: 'local-reversible', inverse,
    apply: (input) => {
      const { id, revision } = notes.append(input);
      changed();
      return { id, revision };
    },
  }), command({
    id: 'note.create', description: 'Create a local Markdown note with a title, tags and links.',
    input: noteDraft.extend({ tags: noteDraft.shape.tags.optional(), links: noteDraft.shape.links.optional() }),
    output: fullNote, risk: 'local-reversible', apply: (input) => service.create({ ...input, tags: input.tags ?? [], links: input.links ?? [] }),
    inverse: (_, caller) => (saved) => () => {
      mutate({ operation: 'remove', id: saved.id, revision: undoRevision(saved) }, caller);
      restored.delete(saved.id);
    },
  }), noteRemoval<C>({ service, reviewTrash, isSticky })];
}

function noteRemoval<C extends Caller>({ service, reviewTrash, isSticky }: Ports) {
  const command = defineCommand<C>();
  const currentNote = (input: z.output<typeof noteVersion>) => {
    const note = service.notes.get(input);
    if (note.revision !== input.revision) throw new CommandRefusal('INPUT', 'This note changed. Read it again before requesting approval.');
    return note;
  };
  return command({
    id: 'note.remove', description: 'Move a note at its current revision to Trash after approval in chat. Prefer stickies.delete for stickies.',
    input: noteVersion, output: z.null(), risk: 'destructive',
    approvalBinding: revisionBinding('1', 'note.remove', noteVersion, (input) => String(currentNote(input).revision)),
    approval: (input) => {
      const note = currentNote(input);
      return isSticky?.(note.id) ? stickyTrashPreview(note) : reviewTrash(note.title);
    },
    apply: (input, caller) => { service.mutate({ ...input, operation: 'remove' }, caller); return null; },
  });
}
