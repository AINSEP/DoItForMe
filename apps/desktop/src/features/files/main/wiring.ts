import type { DatabaseSync } from 'node:sqlite';
import { createImageRaster } from '@difm/library/node';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { z } from 'zod';
import { createViewerTabs } from './tabs.ts';
import { FILES_CHANNELS, type filesViewInput, type FilesView } from '../contracts/index.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from '../../../main/commands/service.ts';
import type { DesktopLibrary } from '../../../main/library-wiring.ts';
import type { TrashService } from '../../../main/trash/service.ts';
import { bindContentReader, registerFilesCommands } from './commands.ts';
import { createFilesService, type OfficePort } from './service.ts';

export function wireFiles({ db, library, trash, registry, office, navigate, ipcMain, assertSender, publishChange }: {
  db: DatabaseSync; library: DesktopLibrary; trash: TrashService; registry: DesktopRegistry; office: OfficePort;
  navigate: (page: string, caller: CommandCaller) => void; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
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
  const tabs = createViewerTabs({ db, service, changed });
  const view = createFilesView(db, changed);
  registerFilesCommands({ registry, service, tabs, navigate: (href, caller) => navigate(href.slice(2), caller),
    read, preview, view, ipcMain, assertSender,
    download: (id) => registry.invoke('library.export', { id }, userCall()) as Promise<boolean>,
    importPaths: (filePaths) => registry.invoke('library.drop', { filePaths }, userCall()) as Promise<import('../../../contracts/library.ts').LibraryImport> });
  return service;
}

function createFilesView(db: DatabaseSync, changed: () => void) {
  db.exec('CREATE TABLE IF NOT EXISTS file_view_preferences (id INTEGER PRIMARY KEY CHECK(id = 1), state TEXT NOT NULL) STRICT');
  const read = db.prepare('SELECT state FROM file_view_preferences WHERE id = 1');
  const write = db.prepare('INSERT INTO file_view_preferences VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state');
  return (input: z.output<typeof filesViewInput>): FilesView => {
    const row = read.get() as { state: string } | undefined;
    const current: FilesView = { view: 'list', sort: 'name', direction: 'asc', inspector: 'details', ...(row ? JSON.parse(row.state) as Partial<FilesView> : {}) };
    if (!Object.keys(input).length) return current;
    const next = { ...current, ...input };
    write.run(JSON.stringify(next));
    changed();
    return next;
  };
}
