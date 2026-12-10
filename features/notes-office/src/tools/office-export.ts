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
    description: 'Export a document or spreadsheet at its saved revision. Get officeId and revision from doc.read or sheet.read_range, then pass officeId as id. Saves the accepted revision in Library from chat. Pending suggestions block export. Ask the owner to review them in the editor.',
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
