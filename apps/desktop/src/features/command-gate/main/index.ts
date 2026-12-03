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
  read: (input: ExportInput) => Promise<T>;
  check: (input: ExportInput, conversationId: string) => void;
  save: (file: T, conversationId: string, validate: () => void) => Promise<unknown>;
}) {
  return {
    id: 'office.export',
    description: 'Export a document or spreadsheet at its saved revision. Get officeId and revision from doc.read or sheet.read_range, then pass officeId as id. Saves the result in Library from chat.',
    input: editorExportInput,
    risk: 'local-reversible' as const,
    apply: async (input: ExportInput, caller: ExportCaller) => {
      if (caller.actor === 'user') return read(input);
      const chatId = caller.chatScope?.libraryChatId;
      if (!chatId) throw new Error('Office export requires an active chat.');
      const validate = () => {
        caller.signal?.throwIfAborted();
        check(input, chatId);
      };
      validate();
      return save(await read(input), chatId, validate);
    },
  };
}
