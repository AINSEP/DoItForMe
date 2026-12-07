import type { Library, LibraryItem } from '@difm/library-media';
import { createSheets, sheetFormat, sheetLimits } from '@difm/sheets';
import { createDuckDbAnalysis, createNodeSheetCodec } from '@difm/sheets/node';
import { libraryItem, type LibraryFileStore } from './composition/bridges/library-files.ts';

export function createDesktopSheets({ library, files }: { library: Library; files: LibraryFileStore }) {
  const api = createSheets({ codec: createNodeSheetCodec({}), analysis: createDuckDbAnalysis({}) });
  const load = async ({ item }: { item: LibraryItem }) => {
    const format = sheetFormat(item);
    if (!format) throw new Error('Choose a CSV or XLSX file from the Library.');
    if (item.size > sheetLimits.bytes) throw new Error('Open a spreadsheet up to 12 MB.');
    const bytes = await files.read({ ...item, limit: item.size });
    if (bytes.length !== item.size) throw new Error('The spreadsheet file is incomplete.');
    return { bytes, format };
  };
  const saveFile = ({ bytes, ...input }: Omit<Parameters<Library['save']>[0], 'stage'> & { bytes: Uint8Array }) =>
    library.save({ ...input, stage: ({ name }) => files.stageBytes({ name, bytes }) });
  const open = async ({ id }: { id: string }) => {
    const source = await load({ item: libraryItem({ library, id }) });
    return { format: source.format, worksheets: await api.open(source) };
  };
  const save = async ({ id, edits, authorize, chatId }: {
    id: string; edits: Parameters<typeof api.save>[0]['edits']; authorize?: () => void; chatId?: string;
  }) => {
    authorize?.();
    const item = libraryItem({ library, id });
    const source = await load({ item });
    const name = item.name.replace(/\.(csv|xlsx)$/iu, '').slice(0, 210);
    const bytes = await api.save({ ...source, edits });
    return saveFile({ name: `${name} (copy).${source.format}`, source: 'sheet-copy', bytes, tags: item.tags,
      ...(chatId ? { link: { kind: 'chat' as const, targetId: chatId } } : {}),
      validate: () => { authorize?.(); libraryItem({ library, id }); } });
  };
  return { api, open, save, load, saveFile, list: library.list };
}

export type DesktopSheets = ReturnType<typeof createDesktopSheets>;
