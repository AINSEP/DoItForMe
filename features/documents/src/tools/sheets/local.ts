import { sheetLimits } from '@difm/sheets';
import { z } from 'zod';
import { command, jsonOutput, type DesktopRegistry } from '../command.js';
import type { VisibleDocument } from '../../core/library-ports.js';
import type { DesktopSheets } from '../../core/sheets-service.js';
import { workspaceFileGrants } from '../pdf/access.js';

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
  registry.register(command({ output: jsonOutput, id: 'sheet.listLocal', description: 'List local CSV or XLSX spreadsheets for the interactive Sheets picker.\nUse when: the renderer populates or filters the Sheets picker list for the user.\nDon\'t use when: opening a specific workbook — use sheet.openLocal instead; or editing cells from chat — use sheet.setRange instead.\nArguments: type ("list"), format ("csv" | "xlsx"), query (filter string up to 240 chars), and offset (non-negative integer; page size is 24).\nReturns: Paginated list of matching local spreadsheets from sheets.list.\nSide effects: None; read-only and UI-only.\nFails when: Called by an agent (HUMAN_REQUIRED) or input fails validation (INPUT).\nKeywords: list spreadsheets, browse CSV, find Excel files.\nExamples: "Show my local Excel files in the Sheets picker"; "Search CSV files in Sheets."', input: list, risk: 'read',
    uiOnly: true, apply: (data) => sheets.list({ mime: sheetMime[data.format], query: data.query, offset: data.offset, limit: 24 }) }));
  registry.register(command({ output: jsonOutput, id: 'sheet.openLocal', description: 'Open a local spreadsheet’s worksheets for interactive viewing and editing in the Sheets page.\nUse when: the renderer loads a selected spreadsheet ID in the Sheets UI.\nDon\'t use when: listing spreadsheets in the picker — use sheet.listLocal instead; or writing cell edits — use sheet.setRange instead.\nArguments: type ("open") and id (spreadsheet UUID).\nReturns: Opened workbook data from sheets.open.\nSide effects: None; read-only and UI-only.\nFails when: Called by an agent (HUMAN_REQUIRED) or id is not a valid UUID (INPUT).\nKeywords: open spreadsheet, load workbook, view Excel sheet.\nExamples: "Open this spreadsheet in the Sheets page"; "Load the worksheets for this file."', input: open,
    risk: 'read', uiOnly: true, apply: sheets.open }));
  registry.register(command({ output: jsonOutput, id: 'sheet.setRange', description: 'Apply cell value or formula edits to a spreadsheet and save a new Library copy.\nUse when: updating one or more cells in a shared or attached spreadsheet.\nDon\'t use when: browsing local spreadsheets in the UI — use sheet.listLocal instead; or opening a workbook interactively — use sheet.openLocal instead.\nArguments: id (UUID of a chat-shared or attached spreadsheet) and edits (array up to sheetLimits.cells of {sheet (1-31 chars), row (0-based), column (0-based), value (string|number|boolean|null), formula? (starting with "=")}).\nReturns: Result from sheets.save referencing the newly saved Library spreadsheet copy.\nSide effects: Saves a new edited spreadsheet copy in the Library; does not overwrite the original file in place.\nFails when: Spreadsheet is not shared/visible in the current chat or input/bounds fail validation (INPUT), or undo is running (BUSY).\nKeywords: edit spreadsheet, update cells, write Excel formula.\nExamples: "Update cell B2 to 450 in this spreadsheet"; "Add a SUM formula in row 10 of the Budget sheet."',
    input: save.omit({ type: true }), risk: 'bulk', apply: (data, caller) => {
      if (caller.actor === 'user') return sheets.save(data);
      const chatId = caller.chatScope?.libraryChatId ?? caller.scope;
      const approved = workspaceFileGrants(caller.chatScope);
      const authorize = () => {
        caller.signal?.throwIfAborted();
        visible({ reference: 'LIB:' + data.id, chatId, approved });
      };
      return sheets.save({ ...data, authorize, chatId });
    } }));
}
