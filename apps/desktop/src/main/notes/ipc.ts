import { noteDraft, noteId, noteLink, noteQuery, noteUpdate } from '@difm/notes';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { NOTES_CHANNELS, documentSourceRef, editTaskDraftInput } from '../../contracts/notes.ts';
import type { ActionReview } from '../action-items/review-store.ts';
import type { TaskService } from '../tasks/service.ts';
import type { bindDocumentImport } from './adapters/file-import.ts';
import type { DesktopNotes } from './service.ts';

type Ipc = { ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void };
type Ports = Ipc & { service: DesktopNotes; tasks: TaskService; review: ActionReview; importDocument: ReturnType<typeof bindDocumentImport> };
const id = z.strictObject({ id: noteId });
const revision = z.number().int().positive();
const mutation = z.discriminatedUnion('operation', [
  noteDraft.extend({ operation: z.literal('create') }),
  noteUpdate.extend({ operation: z.literal('update') }),
  id.extend({ operation: z.literal('remove'), revision }),
]);

function bindIpc({ ipcMain, assertSender }: Ipc) {
  return <S extends z.ZodType>({ channel, schema, run }: { channel: string; schema: S; run: (input: z.output<S>) => unknown }) => {
    ipcMain.handle(channel, (event, input: unknown) => {
      assertSender({ event });
      const data = schema.safeParse(input);
      if (!data.success) throw new Error(data.error.issues[0]?.message ?? 'Invalid Notes or Library request.');
      return run(data.data);
    });
  };
}

export function registerNotesIpc({ service, tasks, review, importDocument, ...ipc }: Ports) {
  const bind = bindIpc(ipc);
  const { notes, documents, changed } = service;
  const empty = z.undefined();
  bind({ channel: NOTES_CHANNELS.search, schema: noteQuery, run: notes.find });
  bind({ channel: NOTES_CHANNELS.get, schema: id, run: notes.get });
  bind({ channel: NOTES_CHANNELS.mutate, schema: mutation, run: service.mutate });
  bind({ channel: NOTES_CHANNELS.links, schema: noteQuery, run: service.links });
  bind({ channel: NOTES_CHANNELS.backlinks, schema: noteLink, run: notes.backlinks });
  bind({ channel: NOTES_CHANNELS.library, schema: noteQuery, run: service.library });
  bind({ channel: NOTES_CHANNELS.preview, schema: documentSourceRef, run: service.preview });
  bind({ channel: NOTES_CHANNELS.image, schema: id, run: documents.image });
  bind({ channel: NOTES_CHANNELS.getDocument, schema: id, run: (input) => {
    const entry = documents.get(input);
    if (!entry) throw new Error('This Library item is unavailable.');
    return entry;
  } });
  bind({ channel: NOTES_CHANNELS.editTaskDraft, schema: editTaskDraftInput, run: tasks.editDraft });
  bind({ channel: NOTES_CHANNELS.import, schema: empty, run: async () => {
    const document = await importDocument();
    if (!document) return null;
    const entry = documents.add({ document });
    changed();
    return entry;
  } });
  bind({ channel: NOTES_CHANNELS.review, schema: empty, run: review.list });
  bind({ channel: NOTES_CHANNELS.decide, schema: id.extend({ approve: z.boolean() }), run: review.decide });
}
