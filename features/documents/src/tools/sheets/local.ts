import { sheetLimits } from '@difm/sheets';
import { z } from 'zod';
import { command, jsonOutput, type DesktopRegistry } from '../command.js';
import type { VisibleDocument } from '../../core/library-ports.js';
import type { DesktopSheets } from '../../core/sheets-service.js';

const sheetMime = { csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const id = z.uuid();
const edit = z.strictObject({
  sheet: z.string().min(1).max(31),
  row: z.number().int().min(0).max(sheetLimits.rows - 1),
  column: z.number().int().min(0).max(sheetLimits.columns - 1),
  value: z.union([z.string().max(sheetLimits.cellChars), z.number(), z.boolean(), z.null()]),
  formula: z.string().startsWith('=').min(2).max(sheetLimits.formulaChars).optional(),
});

export const sheetRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), format: z.enum(['csv', 'xlsx']), query: z.string().max(240), offset: z.number().int().min(0) }),
  z.strictObject({ type: z.literal('open'), id }),
  z.strictObject({ type: z.literal('save'), id, edits: z.array(edit).max(sheetLimits.cells) }),
]);

export function registerLocalSheetCommands({ sheets, registry, visible }: {
  sheets: DesktopSheets; registry: DesktopRegistry; visible: VisibleDocument;
}) {
  const [list, open, save] = sheetRequest.options;
  registry.register(command({ output: jsonOutput, id: 'sheet.listLocal', description: 'List local spreadsheets in the Sheets picker.', input: list, risk: 'read',
    uiOnly: true, apply: (data) => sheets.list({ mime: sheetMime[data.format], query: data.query, offset: data.offset, limit: 24 }) }));
  registry.register(command({ output: jsonOutput, id: 'sheet.openLocal', description: 'Open worksheets for interactive use in the Sheets page.', input: open,
    risk: 'read', uiOnly: true, apply: sheets.open }));
  registry.register(command({ output: jsonOutput, id: 'sheet.setRange', description: 'Apply cell edits to a spreadsheet and save a new Library copy. Chat requires a shared or attached spreadsheet ID.',
    input: save.omit({ type: true }), risk: 'bulk', apply: (data, caller) => {
      if (caller.actor === 'user') return sheets.save(data);
      const authorize = () => {
        caller.signal?.throwIfAborted();
        visible({ reference: 'LIB:' + data.id, chatId: caller.scope });
      };
      return sheets.save({ ...data, authorize, chatId: caller.scope });
    } }));
}
