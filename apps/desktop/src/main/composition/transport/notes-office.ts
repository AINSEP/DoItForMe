import { notesMutation } from '@difm/contracts';
import { NOTES_CHANNELS } from '../../../contracts/notes.ts';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import type { CheckedIpc } from './handle-ipc.ts';

const notesCommandRoutes = [
  [NOTES_CHANNELS.search, 'note.list'],
  [NOTES_CHANNELS.get, 'note.get'],
  [NOTES_CHANNELS.links, 'note.links'],
  [NOTES_CHANNELS.backlinks, 'note.backlinks'],
  [NOTES_CHANNELS.library, 'document.list'],
  [NOTES_CHANNELS.preview, 'document.preview'],
  [NOTES_CHANNELS.image, 'document.image'],
  [NOTES_CHANNELS.getDocument, 'document.get'],
  [NOTES_CHANNELS.deleteDocument, 'document.delete'],
  [NOTES_CHANNELS.editTaskDraft, 'task.editDraft'],
  [NOTES_CHANNELS.import, 'document.import'],
  [NOTES_CHANNELS.review, 'actionItems.list'],
  [NOTES_CHANNELS.inspect, 'actionItems.inspect'],
  [NOTES_CHANNELS.decide, 'actionItems.decide'],
] as const;

const notesMutationCommands = { create: 'note.create', update: 'note.update', remove: 'note.remove' } as const;

export function mountNotesOffice(ipc: CheckedIpc, registry: DesktopRegistry) {
  for (const [channel, name] of notesCommandRoutes) {
    ipc.handleIpc(channel, (input) => registry.invoke(name, input ?? {}, userCall()));
  }
  ipc.handlePort(NOTES_CHANNELS.mutate, notesMutation, ({ operation, ...input }) =>
    registry.invoke(notesMutationCommands[operation], input, userCall()));
}
