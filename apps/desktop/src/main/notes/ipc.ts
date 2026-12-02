import { noteDraft, noteId, noteLink, noteQuery, noteUpdate } from '@difm/notes';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { NOTES_CHANNELS, documentSourceRef, editTaskDraftInput } from '../../contracts/notes.ts';
import type { ActionReview } from '../action-items/review-store.ts';
import type { TaskService } from '../tasks/service.ts';
import type { bindDocumentImport } from './adapters/file-import.ts';
import { registerAction, registerNativeAction, emptyInput } from '../commands/actions.ts';
import { registerNoteEdits } from '../commands/edits.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { DesktopNotes } from './service.ts';

type Ipc = { ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void };
type Ports = Ipc & { registry: DesktopRegistry; service: DesktopNotes; tasks: TaskService; review: ActionReview; importDocument: ReturnType<typeof bindDocumentImport> };
const id = z.strictObject({ id: noteId });
const revision = z.number().int().positive();
const mutation = z.discriminatedUnion('operation', [
  noteDraft.extend({ operation: z.literal('create') }),
  noteUpdate.extend({ operation: z.literal('update') }),
  id.extend({ operation: z.literal('remove'), revision }),
]);

function registerNoteReads({ registry, service }: Ports) {
  const { notes, documents } = service;
  registerAction(registry, { id: 'note.list', description: 'Search local notes by words.', input: noteQuery, risk: 'read', apply: notes.find });
  registerAction(registry, { id: 'note.get', description: 'Read a note and its revision by UUID.', input: id, risk: 'read',
    apply: (input, { actor }) => {
      const note = notes.get(input);
      return actor === 'user' ? note : { ...note, body: note.body.slice(0, 12_000), truncated: note.body.length > 12_000 };
    } });
  registerAction(registry, { id: 'note.links', description: 'Search possible note links.', input: noteQuery, risk: 'read',
    background: true, apply: (input, caller) => service.links(input).filter((link) => service.canReadLink(link, caller)) });
  registerAction(registry, { id: 'note.backlinks', description: 'List notes linking to a provided target.', input: noteLink, risk: 'read',
    background: true, apply: (input, caller) => {
      if (!service.canReadLink(input, caller)) throw new Error('This link target is unavailable.');
      return notes.backlinks(input);
    } });
  registerAction(registry, { id: 'document.list', description: 'Search the linked documents workspace.', input: noteQuery, risk: 'read',
    uiOnly: true, apply: service.library });
  registerAction(registry, { id: 'document.preview', description: 'Preview a linked document in the renderer.', input: documentSourceRef, risk: 'read',
    uiOnly: true, apply: service.preview });
  registerNativeAction(registry, { id: 'document.image', description: 'Read an image for the notes viewer.', input: id, risk: 'read', apply: documents.image });
  registerAction(registry, { id: 'document.get', description: 'Read linked document metadata for the workspace.', input: id, risk: 'read',
    uiOnly: true, apply: (input) => {
      const entry = documents.get(input);
      if (!entry) throw new Error('This Library item is unavailable.');
      return entry;
    } });
}

function registerDocumentActions({ registry, tasks, service, review, importDocument }: Ports) {
  registerAction(registry, { id: 'task.editDraft', description: 'Edit a saved task draft.', input: editTaskDraftInput, risk: 'local-reversible',
    uiOnly: true, apply: tasks.editDraft });
  registerAction(registry, { id: 'document.delete', description: 'Move a linked document to Trash.', input: id,
    risk: 'local-reversible', apply: service.deleteDocument });
  registerAction(registry, { id: 'document.import', description: 'Import a document chosen by the user.', input: emptyInput, risk: 'bulk',
    uiOnly: true, apply: async () => {
      const document = await importDocument();
      if (!document) return null;
      const entry = service.documents.add({ document });
      service.changed();
      return entry;
    } });
  registerAction(registry, { id: 'actionItems.list', description: 'List action items waiting for user review.', input: emptyInput,
    risk: 'read', uiOnly: true, apply: review.list });
  registerAction(registry, { id: 'actionItems.decide', description: 'Accept or dismiss an action item proposal.', input: id.extend({ approve: z.boolean() }),
    risk: 'local-reversible', uiOnly: true, apply: (input, caller) => review.decide(input, caller) });
}

const noteCommands = {
  search: 'note.list', get: 'note.get', links: 'note.links', backlinks: 'note.backlinks',
  library: 'document.list', preview: 'document.preview', image: 'document.image', getDocument: 'document.get', deleteDocument: 'document.delete',
  editTaskDraft: 'task.editDraft', import: 'document.import', review: 'actionItems.list', decide: 'actionItems.decide',
} as const;

export function registerNotesIpc(ports: Ports) {
  const { registry, ipcMain, assertSender, service } = ports;
  registerNoteEdits({ registry, service });
  registerNoteReads(ports);
  registerDocumentActions(ports);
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
