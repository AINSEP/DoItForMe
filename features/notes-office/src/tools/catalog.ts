import { agentDestructive, CommandRefusal, revisionBinding, trashReview } from '@difm/commands';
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
    command({ output: jsonOutput, id: 'note.list',
      description: 'Search local Markdown notes and stickies by words and return matching summaries.\nUse when: Finding a note\'s UUID and current revision before calling note.get, note.update, note.append, or note.remove.\nDon\'t use when: Reading a note\'s full body text — use note.get (or note.search with id) instead; listing Office documents — use doc.list instead.\nArguments: query (required string, max 240 chars; pass "" to list recent notes).\nReturns: NotePage object with notes (array of { id, title, tags, updatedAt, revision }) and truncated (boolean).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if query exceeds 240 chars or extra fields are passed, or UNAVAILABLE if disabled.\nKeywords: list notes, search notes, find note id, markdown notes. Examples: "List my notes about project planning"; "Find the note about meeting minutes".',
      input: noteQuery, risk: 'read', apply: notes.find }),
    command({ output: jsonOutput, id: 'note.get',
      description: 'Read a single local note\'s title, body text, tags, links, and current revision by UUID.\nUse when: Reading full note contents and obtaining its revision before calling note.update, note.append, note.rename, or note.remove.\nDon\'t use when: Searching for notes by keyword — use note.list or note.search instead; reading an Office document — use doc.read instead.\nArguments: id (required note UUID from note.list or note.search).\nReturns: Note object with id, title, body (truncated to 12,000 chars for agent callers with truncated: boolean and sticky: true if it is a sticky), tags, links, revision, and updatedAt.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid UUID, Error if the note does not exist, or UNAVAILABLE if disabled.\nKeywords: read note, get note body, note revision, open note text. Examples: "Read my note about Q2 goals"; "Show me the full text of that note".',
      input: id, risk: 'read',
    example: { id: '00000000-0000-4000-8000-000000000001' },
    apply: (input, { actor }) => {
      const note = notes.get(input);
      return actor === 'user' ? note : { ...note, ...(isSticky?.(input.id) && { sticky: true }), body: note.body.slice(0, 12_000), truncated: note.body.length > 12_000 };
    } }),
    command({ output: jsonOutput, id: 'note.links',
      description: 'Search candidate link targets (notes, tasks, PDFs, or documents) that a note can link to.\nUse when: Finding valid { kind, id } link entries to include in note.create or note.update.\nDon\'t use when: Finding notes that already link to a specific target — use note.backlinks instead; listing notes only — use note.list instead.\nArguments: query (required string, max 240 chars).\nReturns: Array of LinkOption objects ({ kind: "note" | "task" | "pdf" | "document", id, title }) filtered to targets readable by the caller.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid query, or UNAVAILABLE if disabled.\nKeywords: search note links, linkable records, connect note to task, find link target. Examples: "Find items I can link from this note"; "Search for link targets matching roadmap".',
      input: noteQuery, risk: 'read',
    background: true, apply: (input, caller) => service.links(input, caller.actor).filter((link) => canReadLink(link, caller)) }),
    command({ output: jsonOutput, id: 'note.backlinks',
      description: 'List local notes that link to a given note, task, PDF, or document target.\nUse when: Checking which notes reference a specific note, task, PDF, or document.\nDon\'t use when: Searching for targets to link to — use note.links instead; searching notes by text — use note.list instead.\nArguments: kind (required: "note", "task", "pdf", or "document") and id (required UUID of the target).\nReturns: Array of NoteSummary objects ({ id, title, tags, updatedAt, revision }) for notes linking to that target.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if the link target is invalid or unavailable to the caller, or UNAVAILABLE if disabled.\nKeywords: note backlinks, incoming links, notes referencing item, linked notes. Examples: "Which notes link to this task?"; "Show all notes that reference this PDF".',
      input: noteLink, risk: 'read',
    background: true, apply: (input, caller) => {
      if (!canReadLink(input, caller)) throw new CommandRefusal('INPUT', 'This link target is unavailable.');
      return notes.backlinks(input);
    } }),
    command({ output: jsonOutput, id: 'document.list',
      description: 'Search the linked documents workspace for the Notes renderer UI.\nUse when: Called by the desktop Notes UI to list linked Library documents, PDFs, and notes.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use doc.list for Office docs or library tools for Library files instead.\nArguments: query (required string, max 240 chars).\nReturns: Array of LibraryEntry objects ({ kind, id, title, image, format, shared? }).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid query, or UNAVAILABLE if disabled.\nKeywords: linked documents list, notes workspace library, search linked docs. Examples: "List linked documents in the Notes sidebar"; "Search attached docs in Notes".',
      input: noteQuery, risk: 'read',
    uiOnly: true, apply: service.library }),
    command({ output: jsonOutput, id: 'document.preview',
      description: 'Read a text/Markdown preview of a linked PDF, document, or note for the Notes renderer UI.\nUse when: Called by the desktop Notes UI to preview a linked document source.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use note.get, doc.read, or library read tools instead.\nArguments: kind ("pdf", "document", or "note") and id (UUID).\nReturns: NotesLibraryPreview object with title, text, truncated (boolean), and markdown (boolean).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid ref, or UNAVAILABLE if disabled.\nKeywords: preview linked document, notes document preview, view attached doc. Examples: "Preview this linked document in Notes"; "Load text preview for a linked PDF".',
      input: documentSourceRef, risk: 'read',
    uiOnly: true, apply: service.preview }),
    command({ ...nativeOutput, id: 'document.image',
      description: 'Read a linked document image payload for the desktop Notes viewer.\nUse when: Called by the desktop Notes UI to display an image linked inside Notes.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use library/media read tools instead.\nArguments: id (required document UUID).\nReturns: Image data URL or string payload for the renderer.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid UUID, or UNAVAILABLE if disabled.\nKeywords: document image, notes viewer image, load linked image. Examples: "Load an image in the Notes viewer"; "Fetch linked image bytes for Notes".',
      input: id, risk: 'read', apply: documents.image }),
    command({ output: jsonOutput, id: 'document.get',
      description: 'Read metadata for one linked document in the Notes workspace UI.\nUse when: Called by the desktop Notes UI to fetch metadata for a linked Library document.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use doc.read or library tools instead.\nArguments: id (required document UUID).\nReturns: Linked document metadata record.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT if UUID is invalid or the Library item is unavailable, or UNAVAILABLE if disabled.\nKeywords: get linked document, document metadata, notes library item. Examples: "Fetch metadata for a linked document"; "Load linked document details in Notes".',
      input: id, risk: 'read',
    uiOnly: true, apply: (input) => {
      const entry = documents.get(input);
      if (!entry) throw new CommandRefusal('INPUT', 'This Library item is unavailable.');
      return entry;
    } }),
  ];
}

function documentActions<C extends Caller>({ service, importDocument }: Ports<C>) {
  const command = defineCommand<C>();
  const linked = (input: { id: string }) => {
    const entry = service.documents.get(input);
    if (!entry) throw new CommandRefusal('INPUT', 'This Library item is unavailable.');
    return entry;
  };
  return [
    command({ output: jsonOutput, id: 'document.delete',
      description: 'Move a linked document entry to Trash.\nUse when: Removing a linked document record by its UUID.\nDon\'t use when: Moving an Office Doc to Trash — use doc.trash instead; removing a local Markdown note — use note.remove instead.\nArguments: id (required document UUID).\nReturns: Result of deleting/trashing the linked document.\nSide effects: Moves the linked document entry to Trash. Can be restored with trash.restore. Assistant calls ask the owner for approval first.\nFails when: Throws CommandRefusal with code INPUT on invalid UUID or unavailable item, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: delete linked document, trash document, remove notes document. Examples: "Move that linked document to Trash"; "Delete this attached document record".',
      input: id,
    risk: 'local-reversible', riskFor: agentDestructive,
    approvalBinding: revisionBinding('1', 'document.delete', id, (input) => JSON.stringify(linked(input))),
    approval: (input) => trashReview('document', linked(input).title),
    apply: service.deleteDocument }),
    command({ output: jsonOutput, id: 'document.import',
      description: 'Open a file picker for the user to import a document into the linked documents workspace.\nUse when: Called by the desktop UI when the owner clicks Import Document in Notes.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use doc.import_files to import Library files into Office Docs instead.\nArguments: None (empty object {}).\nReturns: Newly added document entry metadata, or null if the user cancelled the file picker.\nSide effects: Adds the chosen file to linked documents and notifies listeners.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on unexpected fields, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: import document file, upload doc to notes, pick document. Examples: "Import a document from my computer into Notes"; "Add a local file to linked documents".',
      input: emptyInput, risk: 'bulk',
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
