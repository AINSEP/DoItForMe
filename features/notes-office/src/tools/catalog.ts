import { CommandRefusal } from '@difm/commands';
import { defineCommand, jsonOutput, type ApprovalPreview, type Caller } from '@difm/commands';
import { z } from 'zod';
import { documentSourceRef, noteId, noteLink, noteQuery, type NoteLink } from '@difm/contracts';
import type { DesktopNotes, ImportedDocument } from '../core/index.js';
import { noteEdits } from './edits.js';

type Ports<C extends Caller> = {
  service: DesktopNotes;
  isSticky?: (id: string) => boolean;
  canReadLink: (link: NoteLink, caller: C) => boolean;
  importDocument: () => Promise<ImportedDocument | null>;
  reviewTrash: (name: string) => ApprovalPreview;
};
const id = z.strictObject({ id: noteId });
const emptyInput = z.strictObject({});
const nativeOutput = { output: z.unknown(), outputSchema: {}, uiOnly: true } as const;

function noteReads<C extends Caller>({ service, canReadLink, isSticky }: Ports<C>) {
  const command = defineCommand<C>();
  const { notes, documents } = service;
  return [
    command({ output: jsonOutput, id: 'note.list', description: 'Search local notes and stickies by words.', input: noteQuery, risk: 'read', apply: notes.find }),
    command({ output: jsonOutput, id: 'note.get', description: 'Read a note and its revision by UUID. Use the ID from note.list.', input: id, risk: 'read',
    example: { id: '00000000-0000-4000-8000-000000000001' },
    apply: (input, { actor }) => {
      const note = notes.get(input);
      return actor === 'user' ? note : { ...note, ...(isSticky?.(input.id) && { sticky: true }), body: note.body.slice(0, 12_000), truncated: note.body.length > 12_000 };
    } }),
    command({ output: jsonOutput, id: 'note.links', description: 'Search possible note links.', input: noteQuery, risk: 'read',
    background: true, apply: (input, caller) => service.links(input).filter((link) => canReadLink(link, caller)) }),
    command({ output: jsonOutput, id: 'note.backlinks', description: 'List notes linking to a provided target.', input: noteLink, risk: 'read',
    background: true, apply: (input, caller) => {
      if (!canReadLink(input, caller)) throw new CommandRefusal('INPUT', 'This link target is unavailable.');
      return notes.backlinks(input);
    } }),
    command({ output: jsonOutput, id: 'document.list', description: 'Search the linked documents workspace.', input: noteQuery, risk: 'read',
    uiOnly: true, apply: service.library }),
    command({ output: jsonOutput, id: 'document.preview', description: 'Preview a linked document in the renderer.', input: documentSourceRef, risk: 'read',
    uiOnly: true, apply: service.preview }),
    command({ ...nativeOutput, id: 'document.image', description: 'Read an image for the notes viewer.', input: id, risk: 'read', apply: documents.image }),
    command({ output: jsonOutput, id: 'document.get', description: 'Read linked document metadata for the workspace.', input: id, risk: 'read',
    uiOnly: true, apply: (input) => {
      const entry = documents.get(input);
      if (!entry) throw new CommandRefusal('INPUT', 'This Library item is unavailable.');
      return entry;
    } }),
  ];
}

function documentActions<C extends Caller>({ service, importDocument }: Ports<C>) {
  const command = defineCommand<C>();
  return [
    command({ output: jsonOutput, id: 'document.delete', description: 'Move a linked document to Trash.', input: id,
    risk: 'local-reversible', apply: service.deleteDocument }),
    command({ output: jsonOutput, id: 'document.import', description: 'Import a document chosen by the user.', input: emptyInput, risk: 'bulk',
    uiOnly: true, apply: async () => {
      const document = await importDocument();
      if (!document) return null;
      const entry = service.documents.add({ document });
      service.changed();
      return entry;
    } }),
  ];
}

export function notesCatalog<C extends Caller>(ports: Ports<C>) {
  return [...noteReads(ports), ...documentActions(ports), ...noteEdits(ports)];
}
