import type { Library } from '@difm/library-media';
import { jsonOutput, command } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import { visibleItem } from '@difm/library-media/tools';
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

const requestInput = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), format: z.enum(['csv', 'xlsx']), query: z.string().max(240), offset: z.number().int().min(0) }),
  z.strictObject({ type: z.literal('open'), id }),
  z.strictObject({ type: z.literal('save'), id, edits: z.array(edit).max(sheetLimits.cells) }),
]);

export function registerSheetsIpc({ ipcMain, assertSender, sheets, library, registry }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; sheets: DesktopSheets; registry: DesktopRegistry; library: Library;
}) {
  const [list, open, save] = requestInput.options;
  registry.register(command({ output: jsonOutput, id: 'sheet.listLocal', description: 'List local spreadsheets in the Sheets picker.', input: list, risk: 'read',
    uiOnly: true, apply: (data) => sheets.list({ mime: sheetMime[data.format], query: data.query, offset: data.offset, limit: 24 }) }));
  registry.register(command({ output: jsonOutput, id: 'sheet.openLocal', description: 'Open worksheets for interactive use in the Sheets page.', input: open,
    risk: 'read', uiOnly: true, apply: sheets.open }));
  registry.register(command({ output: jsonOutput, id: 'sheet.setRange', description: 'Apply cell edits to a spreadsheet and save a new Library copy. Chat requires a shared or attached spreadsheet ID.',
    input: save.omit({ type: true }), risk: 'bulk', apply: (data, caller) => {
      if (caller.actor === 'user') return sheets.save(data);
      const authorize = () => {
        caller.signal?.throwIfAborted();
        visibleItem({ library, reference: 'LIB:' + data.id, chatId: caller.scope });
      };
      return sheets.save({ ...data, authorize, chatId: caller.scope });
    } }));
  ipcMain.handle(SHEETS_CHANNEL, (event, input: unknown) => {
    assertSender({ event });
    const data = requestInput.parse(input);
    if (data.type !== 'save') return registry.invoke(data.type === 'open' ? 'sheet.openLocal' : 'sheet.listLocal', data, userCall());
    return registry.invoke('sheet.setRange', { id: data.id, edits: data.edits }, userCall());
  });
}
