import type { LibraryItem, LibraryPage } from '@difm/contracts';
import type { SheetDocument, SheetEdit, SheetFormat } from '@difm/sheets';

export const SHEETS_CHANNEL = 'difm:sheets:request';

export type SheetsCommand =
  | { type: 'list'; format: SheetFormat; query: string; offset: number }
  | { type: 'open'; id: string }
  | { type: 'save'; id: string; edits: SheetEdit[] };

export interface SheetsBridge {
  request: <C extends SheetsCommand>(input: C) => Promise<{ list: LibraryPage; open: SheetDocument; save: LibraryItem }[C['type']]>;
}
