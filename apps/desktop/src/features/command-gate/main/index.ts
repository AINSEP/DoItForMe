export { legacyInput } from './legacy-input.ts';

import { rendererCommandCall, editorExportInput } from '../contracts/index.ts';

export function rendererInvocation(invoke: (id: string, input: unknown) => Promise<unknown>) {
  return (raw: unknown) => {
    const { id, input } = rendererCommandCall.parse(raw);
    return invoke(id, input);
  };
}

type ExportInput = typeof editorExportInput._output;
type ExportCaller = { actor: 'user' | 'agent'; signal?: AbortSignal; chatScope?: { libraryChatId?: string } };

export function officeExportAction<T>({
  read, check, save,
}: {
  read: (input: ExportInput, acceptedOnly: boolean) => Promise<{ file: T; pendingSuggestions: number; validateRevision: () => void }>;
  check: (input: ExportInput, conversationId: string) => void;
  save: (file: T, conversationId: string, validate: () => void) => Promise<object>;
}) {
  return {
    id: 'office.export',
    description: 'Export a document or spreadsheet at its saved revision. Get officeId and revision from doc.read or sheet.read_range, then pass officeId as id. Saves accepted text in Library from chat and reports any pending suggestions.',
    input: editorExportInput,
    risk: 'local-reversible' as const,
    apply: async (input: ExportInput, caller: ExportCaller) => {
      if (caller.actor === 'user') return (await read(input, false)).file;
      const chatId = caller.chatScope?.libraryChatId;
      if (!chatId) throw new Error('Office export requires an active chat.');
      const validate = () => {
        caller.signal?.throwIfAborted();
        check(input, chatId);
      };
      validate();
      const { file, pendingSuggestions, validateRevision } = await read(input, true);
      const result = await save(file, chatId, () => { validate(); validateRevision(); });
      return { ...result, pendingSuggestions, ...(pendingSuggestions ? {
        message: 'Exported the accepted text. Suggestions are pending owner approval.',
      } : {}) };
    },
  };
}
