import { noteDraft, noteId, noteLink, noteQuery, noteUpdate } from '@difm/notes';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { NOTES_CHANNELS, actionReviewView, documentSourceRef, editTaskDraftInput } from '../../contracts/notes.ts';
import type { ActionReview } from '../action-items/review-store.ts';
import { actionItemHref } from '../../features/tasks-run/contracts/index.ts';
import { redactData } from '../../contracts/redaction.ts';
import type { bindDocumentImport } from './adapters/file-import.ts';
import { emptyInput, jsonOutput, command, nativeOutput } from '../commands/actions.ts';
import { registerNoteEdits } from '../commands/edits.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { DesktopNotes } from './service.ts';

type Ipc = { ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void };
type Ports = Ipc & { registry: DesktopRegistry; service: DesktopNotes; enabled: () => boolean; review: ActionReview; navigate: (page: string) => void; importDocument: ReturnType<typeof bindDocumentImport> };
const id = z.strictObject({ id: noteId });
const reviewQuery = z.strictObject({ offset: z.number().int().nonnegative().optional(), focus: z.uuid().optional() });
const revision = z.number().int().positive();
const mutation = z.discriminatedUnion('operation', [
  noteDraft.extend({ operation: z.literal('create') }),
  noteUpdate.extend({ operation: z.literal('update') }),
  id.extend({ operation: z.literal('remove'), revision }),
]);

function registerNoteReads({ registry, service }: Ports) {
  const { notes, documents } = service;
  registry.register(command({ output: jsonOutput, id: 'note.list', description: 'Search local notes by words.', input: noteQuery, risk: 'read', apply: notes.find }));
  registry.register(command({ output: jsonOutput, id: 'note.get', description: 'Read a note and its revision by UUID.', input: id, risk: 'read',
    apply: (input, { actor }) => {
      const note = notes.get(input);
      return actor === 'user' ? note : { ...note, body: note.body.slice(0, 12_000), truncated: note.body.length > 12_000 };
    } }));
  registry.register(command({ output: jsonOutput, id: 'note.links', description: 'Search possible note links.', input: noteQuery, risk: 'read',
    background: true, apply: (input, caller) => service.links(input).filter((link) => service.canReadLink(link, caller)) }));
  registry.register(command({ output: jsonOutput, id: 'note.backlinks', description: 'List notes linking to a provided target.', input: noteLink, risk: 'read',
    background: true, apply: (input, caller) => {
      if (!service.canReadLink(input, caller)) throw new Error('This link target is unavailable.');
      return notes.backlinks(input);
    } }));
  registry.register(command({ output: jsonOutput, id: 'document.list', description: 'Search the linked documents workspace.', input: noteQuery, risk: 'read',
    uiOnly: true, apply: service.library }));
  registry.register(command({ output: jsonOutput, id: 'document.preview', description: 'Preview a linked document in the renderer.', input: documentSourceRef, risk: 'read',
    uiOnly: true, apply: service.preview }));
  registry.register(command({ ...nativeOutput, id: 'document.image', description: 'Read an image for the notes viewer.', input: id, risk: 'read', apply: documents.image }));
  registry.register(command({ output: jsonOutput, id: 'document.get', description: 'Read linked document metadata for the workspace.', input: id, risk: 'read',
    uiOnly: true, apply: (input) => {
      const entry = documents.get(input);
      if (!entry) throw new Error('This Library item is unavailable.');
      return entry;
    } }));
}

function registerDocumentActions({ registry, service, importDocument }: Ports) {
  registry.register(command({ output: jsonOutput, id: 'document.delete', description: 'Move a linked document to Trash.', input: id,
    risk: 'local-reversible', apply: service.deleteDocument }));
  registry.register(command({ output: jsonOutput, id: 'document.import', description: 'Import a document chosen by the user.', input: emptyInput, risk: 'bulk',
    uiOnly: true, apply: async () => {
      const document = await importDocument();
      if (!document) return null;
      const entry = service.documents.add({ document });
      service.changed();
      return entry;
    } }));
}

function registerReviewActions({ registry, review, enabled, navigate }: Ports) {
  const pending = (id: string) => {
    const item = review.pendingItem(id);
    if (!item) throw new Error('This proposal is no longer pending.');
    return item;
  };
  registry.register(command({ output: jsonOutput, id: 'actionItems.inspect',
    description: 'Invoke to open the evidence or details panel for a pending Action Item UUID. For read-only evidence without navigation, use actionItems.pending with the proposal ID.',
    input: actionReviewView, risk: 'local-reversible',
    apply: ({ id, view }, caller) => {
      if (caller.actor === 'agent' && !enabled()) throw new Error('Enable Action Items before reviewing proposals.');
      const item = pending(id);
      navigate(`${actionItemHref(id).slice(2)}&view=${view}`);
      return caller.actor === 'agent' ? redactData(item) : item;
    },
  }));
  registry.register(command({ output: jsonOutput, id: 'actionItems.list', description: 'Read the pending Action Items from any workspace page in pages of 20. Pass offset for the requested page or focus with a proposal ID. Use actionItems.pending for a link or one proposal by ID. To open the evidence panel, invoke actionItems.inspect.',
    input: reviewQuery, risk: 'read', apply: (input, caller) => {
      if (caller.actor === 'agent') {
        if (!enabled()) throw new Error('Enable Action Items before reviewing proposals.');
      }
      const page = review.listPage(input);
      return caller.actor === 'agent' ? { ...page, items: page.items.map((item) => redactData(item)) } : page;
    } }));
}

const noteCommands = {
  search: 'note.list', get: 'note.get', links: 'note.links', backlinks: 'note.backlinks',
  library: 'document.list', preview: 'document.preview', image: 'document.image', getDocument: 'document.get', deleteDocument: 'document.delete',
  editTaskDraft: 'task.editDraft', import: 'document.import', review: 'actionItems.list', inspect: 'actionItems.inspect', decide: 'actionItems.decide',
} as const;

export function registerNotesIpc(ports: Ports) {
  const { registry, ipcMain, assertSender, service } = ports;
  registerNoteEdits({ registry, service });
  registerNoteReads(ports);
  registerDocumentActions(ports);
  registerReviewActions(ports);
  for (const [key, name] of Object.entries(noteCommands)) {
    ipcMain.handle(NOTES_CHANNELS[key as keyof typeof noteCommands], (event, input: unknown) => {
      assertSender({ event });
      return registry.invoke(name, input ?? {}, userCall());
    });
  }
  ipcMain.handle(NOTES_CHANNELS.mutate, (event, raw: unknown) => {
    assertSender({ event });
    const { operation, ...input } = mutation.parse(raw);
    return registry.invoke('note.' + operation, input, userCall());
  });
}
