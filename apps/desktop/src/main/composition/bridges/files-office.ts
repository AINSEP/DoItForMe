import { FILES_CHANNELS, filesCommandIds, filesRequest } from '@difm/contracts/files';
import { wireFiles, type FilesWiring } from '@difm/library-media/adapters';
import { basename, isAbsolute } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { bindEmbeddedEditors } from '../../views/embedded.ts';
import { liveRecord, type TrashService } from './admin-storage.ts';
import { command, userCall, type CommandCaller, type DesktopCommands, type DesktopRegistry } from '../../commands/service.ts';
import type { bindLibraryFileActions } from './library-files.ts';
import { createImageRaster, readLibraryText } from './library-io.ts';
import { desktopFilesTransaction, desktopFolderTrash } from './library-files-storage.ts';
import type { DesktopLibrary } from './library-resources.ts';

type Transport = {
  ipcMain: Pick<IpcMain, 'handle'>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  publishChange: (input: { channel: string }) => void;
  registry: DesktopRegistry;
};

function bindFilesTransport({ ipcMain, assertSender, registry }: Transport) {
  ipcMain.handle(FILES_CHANNELS.drop, (event, raw: unknown) => {
    assertSender({ event });
    return registry.invoke('files.import', raw, userCall());
  });
  ipcMain.handle(FILES_CHANNELS.request, (event, raw: unknown) => {
    assertSender({ event });
    const { type, ...input } = filesRequest.parse(raw);
    return registry.invoke(filesCommandIds[type], input, userCall());
  });
}

export function wireFilesPage({ commands, views, library, trash, fileActions, report, db, ...ports }: Transport & {
  commands: DesktopCommands; views: { editors: Pick<ReturnType<typeof bindEmbeddedEditors>, 'officeRequest' | 'officeItem'> };
  library: DesktopLibrary; trash: TrashService; db: DatabaseSync;
  fileActions: ReturnType<typeof bindLibraryFileActions>; report?: FilesWiring<CommandCaller>['report'];
}) {
  wireFiles({
    db, registry: ports.registry, command, report,
    changed: () => ports.publishChange({ channel: FILES_CHANNELS.changed }),
    transaction: desktopFilesTransaction(db),
    raster: createImageRaster({ width: 1600, height: 1200, quality: 85 }), library: library.library, files: library.files,
    absolutePath: isAbsolute, basename,
    download: (id, automatic) => fileActions.export({ id, automatic }), importPaths: (filePaths) => fileActions.drop({ filePaths }),
    readText: (item) => readLibraryText({ item, files: library.files, readWord: library.readWord, readExcerpt: library.readExcerpt, maxChars: 20_000 }),
    visibility: { boards: liveRecord('designBoard', 'b.id'), pages: liveRecord('view', 'editable_views.id') },
    trash: desktopFolderTrash(db, trash),
    renames: {
      renameBoard: (input) => ports.registry.invoke('design.board.rename', input, userCall()),
      readDeck: async (id) => await ports.registry.invoke('deck.get', { id }, userCall()) as { revision: number },
      renameDeck: (input) => ports.registry.invoke('deck.rename', input, userCall()),
    },
    backInHistory: (fallback) => { commands.stepHistory('back', fallback.slice(2)); },
    turnScope: (caller) => caller.chatScope,
    navigate: (href, caller) => {
      const page = href.slice(2);
      if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
      else commands.navigate({ page });
    },
    office: { request: views.editors.officeRequest, item: views.editors.officeItem },
  });
  bindFilesTransport(ports);
}
