import { revisionBinding, revisionedInverses, trashingInverse, CommandRefusal } from '@difm/commands';
import { stickyTrashPreview } from './stickies.js';
import { defineCommand, type ApprovalPreview, type Caller, type Command } from '@difm/commands';
import { noteDraft, noteUpdate } from '@difm/contracts';
import { OfficeError } from '@jini-ai/office/storage';
import { z } from 'zod';
import type { DesktopNotes } from '../core/service.js';

const fullNote = noteUpdate.extend({ updatedAt: z.number() });
const noteVersion = noteUpdate.pick({ id: true, revision: true });

type Ports = { service: DesktopNotes; isSticky?: (id: string) => boolean; reviewTrash: (name: string) => ApprovalPreview };

export function noteEdits<C extends Caller>({ service, reviewTrash, isSticky }: Ports): Command<C>[] {
  const command = defineCommand<C>();
  const { notes, changed, mutate } = service;
  const { undoCreate, inverse } = noteUndo(service);
  return [command({
    id: 'note.update',
    description: 'Replace the full title, Markdown body, tags, and links of an existing local note at its current revision.\nUse when: Rewriting a note\'s content or changing its tags or links after reading its current revision with note.get or note.search.\nDon\'t use when: Only adding text to the end — use note.append instead; only renaming the title — use note.rename instead; editing a sticky note — use stickies.update instead.\nArguments: id (UUID), revision (positive integer from note.get), title (1-160 chars), body (string, max 120,000 chars), tags (array of up to 30 strings), and links (array of up to 40 { kind, id } entries).\nReturns: Updated Note object with id, title, body, tags, links, incremented revision, and updatedAt.\nSide effects: Overwrites the note\'s fields and records an undo inverse for this turn.\nFails when: Throws CommandRefusal with code INPUT on invalid fields, Error ("Could not save note.") or revision mismatch error if the note changed, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: edit note, update markdown note, replace note content, update note tags. Examples: "Update my meeting note with the new action items"; "Add a link and tag to my project note".',
    input: noteUpdate, output: fullNote, risk: 'local-reversible',
    apply: (input) => {
      const saved = mutate({ operation: 'update', ...input });
      if (!saved) throw new Error('Could not save note.');
      return saved;
    },
    inverse,
  }), command({
    id: 'note.append',
    description: 'Append Markdown text to the end of an existing local note at its current revision.\nUse when: Adding follow-up notes or extra lines to a note without rewriting the existing body.\nDon\'t use when: Replacing existing content or updating tags/links — use note.update instead; appending to an Office Document — use doc.insert instead.\nArguments: id (UUID from note.list/note.get), revision (positive integer from note.get), and markdown (trimmed non-empty string, max 20,000 chars).\nReturns: Object with id and updated revision.\nSide effects: Appends the Markdown block to the note body, increments revision, notifies listeners, and records an undo inverse.\nFails when: Throws CommandRefusal with code INPUT on invalid fields or empty markdown, Error on missing note or stale revision, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: append to note, add text to note, add follow-up to note. Examples: "Add a follow-up bullet to my dentist note"; "Append these takeaways to my book notes".',
    example: { id: '00000000-0000-4000-8000-000000000001', revision: 1, markdown: 'Follow-up notes' },
    input: noteVersion.extend({ markdown: z.string().trim().min(1).max(20_000) }),
    output: noteVersion, risk: 'local-reversible', inverse,
    apply: (input) => {
      const { id, revision } = notes.append(input);
      changed();
      return { id, revision };
    },
  }), command({
    id: 'note.create',
    description: 'Create a new local Markdown note with a title, body, and optional tags and links.\nUse when: Saving a standalone Markdown note in Notes.\nDon\'t use when: Creating a quick colored sticky on the Stickies board — use stickies.create instead; creating a formatted Office Document — use doc.create instead.\nArguments: title (trimmed string, 1-160 chars), body (string, max 120,000 chars), optional tags (up to 30 strings, default []), and optional links (up to 40 { kind, id } items from note.links, default []).\nReturns: Created Note object with id, title, body, tags, links, revision, and updatedAt.\nSide effects: Creates and saves the new note and records an undo inverse to remove it if undone.\nFails when: Throws CommandRefusal with code INPUT on missing title or invalid tags/links, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: create note, new markdown note, write note, save quick note. Examples: "Create a note titled Grocery List with milk and eggs"; "Save these ideas as a new note tagged work".',
    input: noteDraft.extend({ tags: noteDraft.shape.tags.optional(), links: noteDraft.shape.links.optional() }),
    output: fullNote, risk: 'local-reversible', apply: (input) => service.create({ ...input, tags: input.tags ?? [], links: input.links ?? [] }),
    inverse: (_, caller) => (saved) => trashingInverse(`Note: ${saved.title}`, undoCreate(saved, caller)),
  }), noteRemoval<C>({ service, reviewTrash, isSticky })];
}

/** Undefined once the note is gone, so its undo is refused as stale rather than failing to read. */
function currentRevision({ notes }: DesktopNotes, id: string) {
  try { return notes.get({ id }).revision; }
  catch (error) {
    if (error instanceof OfficeError && error.code === 'not-found') return undefined;
    throw error;
  }
}

function noteUndo(service: DesktopNotes) {
  const { notes, changed, mutate } = service;
  const revisioned = revisionedInverses((id) => currentRevision(service, id));
  const undoCreate = (saved: z.output<typeof fullNote>, caller: Caller) => revisioned(saved, undefined, (revision) => {
    mutate({ operation: 'remove', id: saved.id, revision }, caller);
  });
  const inverse = ({ id }: { id: string }) => {
    const previous = notes.get({ id });
    return ({ revision }: { revision: number }) => revisioned({ id, revision }, previous.revision, (expected) => {
      notes.restore({ note: previous, expected });
      changed();
      return expected + 1;
    });
  };
  return { undoCreate, inverse };
}

function noteRemoval<C extends Caller>({ service, reviewTrash, isSticky }: Ports) {
  const command = defineCommand<C>();
  const currentNote = (input: z.output<typeof noteVersion>) => {
    const note = service.notes.get(input);
    if (note.revision !== input.revision) throw new CommandRefusal('INPUT', 'This note changed. Read it again before requesting approval.');
    return note;
  };
  return command({
    id: 'note.remove',
    approvalCopy: { title: 'Delete this note?', summary: 'Removes this note from your notes.', actionVerb: 'Delete' },
    description: 'Move a local note at its current revision to Trash after owner approval.\nUse when: Deleting a regular local note after reading its id and current revision with note.get or note.search.\nDon\'t use when: Deleting a sticky note — prefer stickies.delete instead; trashing an Office Doc — use doc.trash instead.\nArguments: id (UUID from note.list/note.get) and revision (positive integer matching current revision).\nReturns: null.\nSide effects: Moves the note to Trash after owner confirmation (destructive risk). Restore with trash.restore.\nFails when: Throws CommandRefusal with code INPUT if UUID is invalid or revision no longer matches the note, CHANGED if modified during approval, CommandApprovalError if declined or cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: delete note, trash note, remove markdown note. Examples: "Delete my old draft note"; "Move that scratchpad note to Trash".',
    input: noteVersion, output: z.null(), risk: 'destructive',
    approvalBinding: revisionBinding('1', 'note.remove', noteVersion, (input) => String(currentNote(input).revision)),
    approval: (input) => {
      const note = currentNote(input);
      return isSticky?.(note.id) ? stickyTrashPreview(note) : reviewTrash(note.title);
    },
    apply: (input, caller) => { service.mutate({ ...input, operation: 'remove' }, caller); return null; },
  });
}
