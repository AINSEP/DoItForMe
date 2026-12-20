import { CommandRefusal } from '@difm/commands';
import { ToolInputError } from '@jini-ai/core';
import { editorExportInput } from '@difm/contracts';

type ExportInput = typeof editorExportInput._output;
type ExportCaller = { actor: 'user' | 'agent'; signal?: AbortSignal; chatScope?: { libraryChatId?: string } };

export function officeExportAction<T>({
  read, check, save,
}: {
  read: (input: ExportInput) => Promise<{ file: T; pendingSuggestions: number; validateRevision: () => void }>;
  check: (input: ExportInput, conversationId: string) => void;
  save: (file: T, conversationId: string, validate: () => void) => Promise<object>;
}) {
  return {
    id: 'office.export',
    description: 'Export an Office Document or Spreadsheet at its saved revision into Library.\nUse when: Exporting a saved spreadsheet or document by officeId and saved revision (obtained from doc.read or sheet.read_range). Pending suggestions block export and must be reviewed by the owner in the editor.\nDon\'t use when: Exporting the currently open document as PDF/DOCX with automatic draft save — use doc.export instead; saving edits without exporting — use doc.save instead.\nArguments: id (required officeId UUID from doc.read or sheet.read_range), revision (saved revision integer), format, and optional node for an embedded editor.\nReturns: Saved Library export metadata object with pendingSuggestions: 0 (or raw file bytes for user callers).\nSide effects: Saves the exported file into Library for the active chat. Does not accept pending suggestions.\nFails when: Throws CommandRefusal with code INPUT outside an active chat or on invalid input, ToolInputError if pending suggestions exist, or UNAVAILABLE if disabled.\nKeywords: export office file, export spreadsheet, save sheet to library, export saved revision. Examples: "Export my Budget spreadsheet to Library"; "Save a copy of this Office file to my Library".',
    input: editorExportInput,
    risk: 'local-reversible' as const,
    apply: async (input: ExportInput, caller: ExportCaller) => {
      if (caller.actor === 'user') return (await read(input)).file;
      const chatId = caller.chatScope?.libraryChatId;
      if (!chatId) throw new CommandRefusal('INPUT', 'Office export requires an active chat.');
      const validate = () => {
        caller.signal?.throwIfAborted();
        check(input, chatId);
      };
      validate();
      const { file, pendingSuggestions, validateRevision } = await read(input);
      if (pendingSuggestions) throw new ToolInputError({ message: 'The owner must review pending suggestions before exporting.' });
      const result = await save(file, chatId, () => { validate(); validateRevision(); });
      return { ...result, pendingSuggestions: 0 };
    },
  };
}
