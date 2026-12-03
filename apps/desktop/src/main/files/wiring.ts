import type { DatabaseSync } from 'node:sqlite';
import { createImageRaster } from '@difm/library/node';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { FILES_CHANNELS } from '../../contracts/files.ts';
import type { DesktopRegistry } from '../commands/service.ts';
import type { DesktopLibrary } from '../library-wiring.ts';
import type { TrashService } from '../trash/service.ts';
import { bindContentReader, registerFilesCommands } from './commands.ts';
import { createFilesService, type OfficePort } from './service.ts';

export function wireFiles({ db, library, trash, registry, office, navigate, ipcMain, assertSender, publishChange }: {
  db: DatabaseSync; library: DesktopLibrary; trash: TrashService; registry: DesktopRegistry; office: OfficePort;
  navigate: (page: string) => void; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  publishChange: (input: { channel: string }) => void;
}) {
  const changed = () => publishChange({ channel: FILES_CHANNELS.changed });
  const service = createFilesService({ db, library: library.library, files: library.files, trash, registry, office, changed });
  const read = bindContentReader({ db, library: library.library, files: library.files, readWord: library.readWord });
  const raster = createImageRaster({ width: 1600, height: 1200, quality: 85 });
  const preview = async (key: string) => {
    const entry = service.find(key);
    const item = entry.libraryId ? library.library.get({ id: entry.libraryId }) : undefined;
    if (item?.kind !== 'image') return {};
    const result = await raster({ filePath: library.files.blobPath(item), mime: item.mime });
    return result ? { bytes: new Uint8Array(result.data) } : {};
  };
  registerFilesCommands({ registry, service, office, navigate, read, preview, ipcMain, assertSender });
  return service;
}
