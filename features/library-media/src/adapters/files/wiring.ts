import type { Caller } from '@difm/commands';
import type { FilesDatabase } from './ports.js';
import { z } from 'zod';
import { viewerSheetSizing } from '@difm/contracts';
import { filesViewInput, type FilesView } from '@difm/contracts/files';
import { registerFilesCommands, type FilesCommandPorts } from '../../tools/files.js';
import { bindContentReader, type ReadText } from './search.js';
import { createFilesService, type FilesPorts } from './service.js';

export type FilesWiring<C extends Caller> = FilesPorts & Omit<FilesCommandPorts<C>, 'service' | 'view' | 'read' | 'preview'> & {
  readText: ReadText;
  raster: (input: { filePath: string; mime: string }) => Promise<{ data: Uint8Array } | undefined>;
};

export function wireFiles<C extends Caller>({ db, library, files, readText, raster, ...ports }: FilesWiring<C>) {
  const service = createFilesService({ db, library, files, ...ports });
  const read = bindContentReader({ db, library, readText, report: ports.report });
  const preview = async (key: string) => {
    const entry = service.find(key);
    const item = entry.libraryId ? library.get({ id: entry.libraryId }) : undefined;
    if (item?.kind !== 'image') return {};
    const result = await raster({ filePath: files.blobPath(item), mime: item.mime });
    return result ? { bytes: new Uint8Array(result.data) } : {};
  };
  const view = createFilesView(db, ports.changed);
  registerFilesCommands({ ...ports, service, read, preview, view });
  return service;
}

function savedView(saved: Record<string, unknown>): FilesView {
  const { shape } = filesViewInput;
  return {
    sort: shape.sort.safeParse(saved.sort).data ?? 'name',
    direction: shape.direction.safeParse(saved.direction).data ?? 'asc',
    sheetHeight: shape.sheetHeight.safeParse(saved.sheetHeight).data ?? viewerSheetSizing.initial,
    inspector: shape.inspector.safeParse(saved.inspector).data ?? 'hidden',
    panel: shape.panel.safeParse(saved.panel).data ?? 'hidden',
    openFiles: shape.openFiles.safeParse(saved.openFiles).data ?? [],
  };
}

function createFilesView(db: FilesDatabase, changed: () => void) {
  const read = db.prepare('SELECT state FROM file_view_preferences WHERE id = 1');
  const write = db.prepare('INSERT INTO file_view_preferences VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state');
  return (input: z.output<typeof filesViewInput>): FilesView => {
    const row = read.get() as { state: string } | undefined;
    const current = savedView(row ? JSON.parse(row.state) as Record<string, unknown> : {});
    if (!Object.keys(input).length) return current;
    const next = { ...current, ...input, openFiles: [...new Set(input.openFiles ?? current.openFiles)] };
    if (JSON.stringify(next) === JSON.stringify(current)) return current;
    write.run(JSON.stringify(next));
    changed();
    return next;
  };
}
