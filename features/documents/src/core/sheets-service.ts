import { CommandRefusal } from '@difm/commands';
import type { LibraryItem, OfficeDocumentsPort } from '@difm/contracts';
import { sheetFormat, sheetLimits, type createSheets, type SheetDocument, type SheetFormat, type Worksheet } from '@difm/sheets';
import type { DocumentLibrary, DocumentSave } from './library-ports.js';

export const emptyWorksheet = (name = 'Sheet1'): Worksheet => ({ name, rows: 0, columns: 0, cells: [] });

export interface DesktopSheets {
  api: ReturnType<typeof createSheets>;
  load(input: { item: LibraryItem }): Promise<{ bytes: Uint8Array; format: SheetFormat }>;
  open(input: { id: string }): Promise<SheetDocument>;
  save(input: { id: string; edits: Parameters<DesktopSheets['api']['save']>[0]['edits']; authorize?: () => void; chatId?: string }): Promise<LibraryItem>;
  saveFile(input: DocumentSave): Promise<LibraryItem>;
  list: DocumentLibrary['list'];
}

export function createDesktopSheets({ library, api }: { library: Pick<DocumentLibrary, 'get' | 'list' | 'read' | 'save'>; api: ReturnType<typeof createSheets> }): DesktopSheets {
  const itemById = (id: string) => {
    const item = library.get({ id });
    if (!item) throw new CommandRefusal('INPUT', 'File is unavailable.');
    return item;
  };
  const load = async ({ item }: { item: LibraryItem }) => {
    const format = sheetFormat(item);
    if (!format) throw new CommandRefusal('INPUT', 'Choose a CSV or XLSX file from the Library.');
    if (item.size > sheetLimits.bytes) throw new CommandRefusal('INPUT', 'Open a spreadsheet up to 12 MB.');
    const bytes = await library.read({ sha256: item.sha256, limit: item.size });
    if (bytes.length !== item.size) throw new Error('The spreadsheet file is incomplete.');
    return { bytes, format };
  };
  const saveFile = (input: DocumentSave) => library.save(input);
  const open = async ({ id }: { id: string }) => {
    const source = await load({ item: itemById(id) });
    const worksheets = await api.open(source);
    const grid = await api.grid({ ...source, worksheets });
    return { format: source.format, worksheets, ...(grid ? { grid } : {}) };
  };
  const save = async ({ id, edits, authorize, chatId }: {
    id: string; edits: Parameters<typeof api.save>[0]['edits']; authorize?: () => void; chatId?: string;
  }) => {
    authorize?.();
    const item = itemById(id);
    const source = await load({ item });
    const name = item.name.replace(/\.(csv|xlsx)$/iu, '').slice(0, 210);
    const bytes = await api.save({ ...source, edits });
    return saveFile({ name: `${name} (copy).${source.format}`, source: 'sheet-copy', bytes, tags: item.tags,
      ...(chatId ? { link: { kind: 'chat' as const, targetId: chatId } } : {}),
      validate: () => { authorize?.(); itemById(id); } });
  };
  return { api, open, save, load, saveFile, list: library.list };
}


export function officeWorkbookPort(sheets: Pick<DesktopSheets, 'open' | 'load'>): OfficeDocumentsPort<Worksheet, Awaited<ReturnType<DesktopSheets['open']>>> {
  return {
    emptyWorksheet,
    openWorkbook: sheets.open,
    originalWorkbook: async (item) => {
      const original = await sheets.load({ item });
      return original.format === 'xlsx' ? original.bytes : undefined;
    },
  };
}
