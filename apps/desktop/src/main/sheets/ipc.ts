import { sheetLimits } from '@difm/sheets';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { SHEETS_CHANNEL } from '../../contracts/sheets.ts';
import type { DesktopSheets } from '../sheets-wiring.ts';

const sheetMime = { csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const id = z.uuid();
const edit = z.strictObject({
  sheet: z.string().min(1).max(31),
  row: z.number().int().min(0).max(sheetLimits.rows - 1),
  column: z.number().int().min(0).max(sheetLimits.columns - 1),
  value: z.union([z.string().max(sheetLimits.cellChars), z.number(), z.boolean(), z.null()]),
  formula: z.string().startsWith('=').min(2).max(sheetLimits.formulaChars).optional(),
});

const command = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), format: z.enum(['csv', 'xlsx']), query: z.string().max(240), offset: z.number().int().min(0) }),
  z.strictObject({ type: z.literal('open'), id }),
  z.strictObject({ type: z.literal('save'), id, edits: z.array(edit).max(sheetLimits.cells) }),
]);

export function registerSheetsIpc({ ipcMain, assertSender, sheets }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; sheets: DesktopSheets;
}) {
  ipcMain.handle(SHEETS_CHANNEL, (event, input: unknown) => {
    assertSender({ event });
    const parsed = command.safeParse(input);
    if (!parsed.success) throw new Error('Invalid spreadsheet request.');
    const data = parsed.data;
    if (data.type === 'list') return sheets.list({ mime: sheetMime[data.format], query: data.query, offset: data.offset, limit: 24 });
    if (data.type === 'open') return sheets.open(data);
    return sheets.save(data);
  });
}
