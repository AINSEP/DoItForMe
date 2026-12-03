import type { DatabaseSync } from 'node:sqlite';
import { createImageRaster } from '@difm/library/node';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { FILES_CHANNELS, filesViewInput, type FilesView } from '../contracts/index.ts';
import type { CommandCaller } from '../../../main/commands/service.ts';
import { bindContentReader, registerFilesCommands, type FilesCommandPorts } from './commands.ts';
import type { ReadText } from './search.ts';
import { createFilesService, type FilesPorts } from './service.ts';

export function wireFiles({ db, library, trash, visibility, files, readText, registry, office, navigate, ipcMain, assertSender, publishChange, download, importPaths }:
Omit<FilesPorts, 'changed'> & Pick<FilesCommandPorts, 'download' | 'importPaths'> & {
  readText: ReadText;
  navigate: (page: string, caller: CommandCaller) => void; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  publishChange: (input: { channel: string }) => void;
}) {
  const changed = () => publishChange({ channel: FILES_CHANNELS.changed });
  const service = createFilesService({ db, library, files, trash, visibility, registry, office, changed });
  const read = bindContentReader({ db, library, readText });
  const raster = createImageRaster({ width: 1600, height: 1200, quality: 85 });
  const preview = async (key: string) => {
    const entry = service.find(key);
    const item = entry.libraryId ? library.get({ id: entry.libraryId }) : undefined;
    if (item?.kind !== 'image') return {};
    const result = await raster({ filePath: files.blobPath(item), mime: item.mime });
    return result ? { bytes: new Uint8Array(result.data) } : {};
  };
  const view = createFilesView(db, changed);
  registerFilesCommands({ registry, service, navigate: (href, caller) => navigate(href.slice(2), caller),
    read, preview, view, ipcMain, assertSender, download, importPaths });
  return service;
}

function createFilesView(db: DatabaseSync, changed: () => void) {
  db.exec('CREATE TABLE IF NOT EXISTS file_view_preferences (id INTEGER PRIMARY KEY CHECK(id = 1), state TEXT NOT NULL) STRICT');
  const read = db.prepare('SELECT state FROM file_view_preferences WHERE id = 1');
  const write = db.prepare('INSERT INTO file_view_preferences VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state');
  return (input: z.output<typeof filesViewInput>): FilesView => {
    const row = read.get() as { state: string } | undefined;
    const saved = row ? JSON.parse(row.state) as Record<string, unknown> : {};
    const current: FilesView = {
      sort: filesViewInput.shape.sort.safeParse(saved.sort).data ?? 'name',
      direction: filesViewInput.shape.direction.safeParse(saved.direction).data ?? 'asc',
      inspector: filesViewInput.shape.inspector.safeParse(saved.inspector).data ?? 'hidden',
      panel: filesViewInput.shape.panel.safeParse(saved.panel).data ?? 'hidden',
    };
    if (!Object.keys(input).length) return current;
    const next = { ...current, ...input };
    if (JSON.stringify(next) === JSON.stringify(current)) return current;
    write.run(JSON.stringify(next));
    changed();
    return next;
  };
}
