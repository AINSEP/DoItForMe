import { wireMeetingRecording } from '../../../features/meeting/main/index.ts';
import { recordingChannels, recordingSource } from '../../../features/meeting/contracts/index.ts';
import { type TrashService } from '../../trash/service.ts';
import { userCall, type DesktopCommands, type DesktopRegistry } from '../../commands/service.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { wireDesktopNotes } from '../bridges/notes-office.ts';
import { createChatReferences } from '../../chat-references.ts';
import { transcriptSource, libraryReference } from '../../../contracts/library.ts';
import { startDesktopLibrary } from '../bridges/library-resources.ts';
import type { ServicePorts } from '../ports.ts';
import type { openChatHistory } from './chat.ts';

export function wireRecording({ ipcMain, publishChange, diagnostics, registry, commands, assertSender, library, notes, chats, trash }:
  Pick<ServicePorts, 'ipcMain' | 'publishChange' | 'diagnostics'> & {
    registry: DesktopRegistry; commands: DesktopCommands; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
    library: Awaited<ReturnType<typeof startDesktopLibrary>>; notes: ReturnType<typeof wireDesktopNotes>;
    chats: ReturnType<typeof openChatHistory>['chats']; trash: TrashService;
  }) {
  const references = createChatReferences({ registry, db: chats.db, library: library.library, notes: notes.notes, report: diagnostics?.record });
  const recording = wireMeetingRecording({ ipcMain, registry, assertSender,
    userCall: (libraryChatId) => libraryChatId ? { ...userCall(), chatScope: { externalWritesAllowed: false, libraryChatId } } : userCall(),
    changed: () => publishChange({ channel: recordingChannels.changed }),
    save: async ({ name, bytes, mime, chatId }) => {
      const item = await library.library.save({ name, source: recordingSource,
        ...(chatId ? { link: { kind: 'chat', targetId: chatId } } : {}),
        stage: async ({ name }) => {
          const staged = await library.files.stageBytes({ name, bytes });
          return { ...staged, info: { ...staged.info, mime, kind: 'other' } };
        },
      });
      return { name: item.name, reference: libraryReference(item), path: `#/library/${item.id}` };
    },
    exists: (file) => Boolean(library.library.get({ id: file.reference.slice(4) })),
    trash: (file, caller) => { trash.move('library', [file.reference.slice(4)], caller); },
    get: (reference, transcriptOnly) => {
      const item = library.library.get({ id: reference.slice(4) });
      if (!item || (item.source !== transcriptSource && (transcriptOnly || item.source !== recordingSource))) {
        throw new Error('This recording or transcript is unavailable.');
      }
      return { name: item.name, reference, path: `#/library/${item.id}` };
    },
    open: ({ path }) => { commands.navigate({ page: path.slice(2) }); },
    grant: references.add,
  });
  return { references, recording };
}
