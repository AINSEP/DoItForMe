import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { recordingChannels, recordingRendererRequest, recordingRequest, recordingSource } from '@difm/contracts/recording';
import type { CaptureInstruction, RecordingFile, RecordingStatus } from '@difm/contracts/recording';
import type { AudioData } from '@difm/contracts/audio';
import type { z } from 'zod';
import type { TrashService } from '../bridges/admin-storage.ts';
import { userCall, type DesktopCommands, type DesktopRegistry } from '../../commands/service.ts';
import type { IpcMainInvokeEvent, WebContents } from 'electron';
import { wireDesktopNotes } from '../bridges/notes-office.ts';
import { createChatReferences } from '../../chat-references.ts';
import { transcriptSource, libraryReference } from '../../../contracts/library.ts';
import { startDesktopLibrary } from '../bridges/library-resources.ts';
import type { ServicePorts } from '../ports.ts';
import type { openChatHistory } from './chat.ts';

type Handler<Schema extends z.ZodType> = (sender: WebContents, input: z.infer<Schema>) => unknown;
type RecordingLifecycle = {
  closeWindow(contents: WebContents): Promise<RecordingStatus> | undefined;
  close(): Promise<RecordingStatus> | undefined;
};

type Host = Pick<ServicePorts, 'ipcMain' | 'publishChange' | 'diagnostics' | 'bundledDir'> & {
  registry: DesktopRegistry; commands: DesktopCommands; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  library: Awaited<ReturnType<typeof startDesktopLibrary>>; notes: ReturnType<typeof wireDesktopNotes>;
  chats: ReturnType<typeof openChatHistory>['chats']; trash: TrashService;
};

export async function wireRecording(host: Host) {
  const { bundledDir, diagnostics, registry, library, notes, chats } = host;
  const references = createChatReferences({ registry, db: chats.db, library: library.library, notes: notes.notes, report: diagnostics?.record });
  const entry = path.join(bundledDir, 'meetings', 'index.mjs');
  if (!existsSync(entry)) return { references, recording: undefined };
  const input = meetingPorts(host, references);
  try {
    const plugin = await import(pathToFileURL(entry).href) as { mountMeeting(ports: typeof input): RecordingLifecycle };
    return { references, recording: plugin.mountMeeting(input) };
  } catch (error) {
    diagnostics?.record({ operation: 'meeting.load_plugin', error });
    return { references, recording: undefined };
  }
}

function meetingPorts({ ipcMain, publishChange, diagnostics, registry, commands, assertSender, library, trash }: Host,
  references: ReturnType<typeof createChatReferences>) {
  function checked<Schema extends z.ZodType>(schema: Schema, handler: Handler<Schema>) {
    return (event: IpcMainInvokeEvent, raw: unknown) => {
      assertSender({ event });
      return handler(event.sender, schema.parse(raw));
    };
  }
  return {
    registry,
    onRenderer: (handler: Handler<typeof recordingRendererRequest>) => ipcMain.handle(recordingChannels.renderer, checked(recordingRendererRequest, handler)),
    onRequest: (handler: Handler<typeof recordingRequest>) => ipcMain.handle(recordingChannels.request, checked(recordingRequest, handler)),
    capture: {
      isOpen: (sender: WebContents) => !sender.isDestroyed(),
      onClose: (sender: WebContents, listener: () => void) => { sender.once('destroyed', listener); },
      send: (sender: WebContents, instruction: CaptureInstruction) => sender.send(recordingChannels.capture, instruction),
    },
    now: Date.now, newId: randomUUID,
    after: (ms: number, work: () => void) => {
      const timer = setTimeout(work, ms);
      return () => clearTimeout(timer);
    },
    reportSaveFailure: (error: unknown) => diagnostics?.record({ operation: 'meeting.save_recording', error }),
    userCall: (libraryChatId?: string) => libraryChatId ? { ...userCall(), chatScope: { externalWritesAllowed: false, libraryChatId } } : userCall(),
    changed: () => publishChange({ channel: recordingChannels.changed }),
    save: async ({ name, bytes, mime, chatId }: { name: string; bytes: Buffer; mime: AudioData['mime']; chatId?: string }) => {
      const item = await library.library.save({ name, source: recordingSource,
        ...(chatId ? { link: { kind: 'chat', targetId: chatId } } : {}),
        stage: async ({ name }) => {
          const staged = await library.files.stageBytes({ name, bytes });
          return { ...staged, info: { ...staged.info, mime, kind: 'other' } };
        },
      });
      return { name: item.name, reference: libraryReference(item), path: `#/library/${item.id}` };
    },
    exists: (file: RecordingFile) => Boolean(library.library.get({ id: file.reference.slice(4) })),
    trash: (file: RecordingFile, caller: ReturnType<typeof userCall>) => { trash.move('library', [file.reference.slice(4)], caller); },
    get: (reference: string, transcriptOnly: boolean) => {
      const item = library.library.get({ id: reference.slice(4) });
      if (!item || (item.source !== transcriptSource && (transcriptOnly || item.source !== recordingSource))) {
        throw new Error('This recording or transcript is unavailable.');
      }
      return { name: item.name, reference, path: `#/library/${item.id}` };
    },
    open: ({ path }: RecordingFile) => { commands.navigate({ page: path.slice(2) }); },
    grant: references.add,
  };
}
