import { CommandRefusal, StaleInverseError } from '@difm/commands';
import { ToolInputError } from '@jini-ai/core';
import { createSavedExporter, officeExportAction as jiniExportAction, type ExportFormat } from '@jini-ai/office/export';
import { OfficeError } from '@jini-ai/office/storage';
import { editorExportInput } from '@difm/contracts';

type ExportInput = typeof editorExportInput._output;
type ExportCaller = { actor: 'user' | 'agent'; signal?: AbortSignal; chatScope?: { libraryChatId?: string } };
type ExportFile = { name: string; mime: string; bytes: Uint8Array };
type SavedRef = Awaited<ReturnType<Parameters<typeof createSavedExporter>[0]['resolve']>>['ref'];

/** The opened editor, with the app's own PDF, Word and spreadsheet writers behind `write`. */
export type ExportSource = {
  kind: 'Document' | 'Spreadsheet';
  revision: number;
  pendingSuggestions: number;
  write(format: ExportInput['format'], sheet?: string): Promise<ExportFile>;
  validateRevision(): void;
};
type Ports = {
  open: (input: ExportInput) => Promise<ExportSource>;
  check: (input: ExportInput, conversationId: string) => void;
  save: (file: ExportFile, conversationId: string, validate: () => void) => Promise<{ id: string; name: string }>;
};

const formats: Record<ExportSource['kind'], readonly ExportFormat[]> = { Document: ['docx', 'pdf', 'md', 'html'], Spreadsheet: ['csv', 'xlsx'] };

/** Checked here so these refusals keep the app's texts; Jini's own say the same in other words. */
function assertExportable(source: ExportSource, input: ExportInput, actor: ExportCaller['actor']) {
  if (source.revision !== input.revision) throw new StaleInverseError('The editor changed. Open the current revision and retry.');
  // A person downloads the accepted text. The assistant waits until the owner has reviewed the suggestions.
  if (actor === 'agent' && source.pendingSuggestions) {
    throw new ToolInputError({ message: 'The owner must review pending suggestions before exporting.' });
  }
  if (!formats[source.kind].includes(input.format)) throw new Error('Choose an export format for this editor.');
}

/** One export per call: every port acts on the single editor that `resolve` opens. */
function exportFor({ open, check, save }: Ports, input: ExportInput, { actor, signal }: ExportCaller) {
  let source!: ExportSource;
  let conversationId!: string;
  const validate = () => {
    signal?.throwIfAborted();
    check(input, conversationId);
  };
  const write = async ({ format, sheet }: { format: ExportFormat; sheet?: string | undefined }) => {
    const { name, mime, bytes } = await source.write(format as ExportInput['format'], sheet);
    return { name, mimeType: mime, bytes };
  };
  const exporter = createSavedExporter({
    resolve: async () => {
      source = await open(input);
      assertExportable(source, input, actor);
      // Opening already refuses an item in Trash.
      return { piece: source.kind === 'Document' ? 'docs' : 'spreadsheets', ref: input.id as SavedRef, expectedRevision: input.revision,
        trashed: false, target: { ref: input.id as never } };
    },
    docs: { export: write },
    spreadsheets: { export: write },
    // The Library save checks the record, chat, Trash state and revision again as it commits.
    artifacts: { save: async ({ file }) => {
      const item = await save({ name: file.name, mime: file.mimeType, bytes: file.bytes }, conversationId, () => {
        validate();
        source.validateRevision();
      });
      return { ref: item.id as never, revision: 1, name: item.name, mimeType: file.mimeType, shared: false, trashed: false };
    } },
  });
  return jiniExportAction(exporter, async (_request, chatId) => {
    conversationId = chatId;
    validate();
    return { ref: input.id as never, expectedRevision: null };
  }, ({ ref, name }) => ({ libraryId: ref, name, reference: `LIB:${ref}`, path: `#/library/${ref}` }));
}

/** Jini's refusal for a missing chat and its cancellation, in the forms commands report. */
function refusal(error: unknown, { signal }: ExportCaller) {
  if (!(error instanceof OfficeError)) return error;
  if (error.code === 'cancelled') signal?.throwIfAborted();
  return error.code === 'invalid-data' ? new CommandRefusal('INPUT', error.message, { cause: error }) : error;
}

export function officeExportAction(ports: Ports) {
  return {
    id: 'office.export',
    description: 'Export an Office Document or Spreadsheet at its saved revision into Library.\nUse when: Exporting a saved spreadsheet or document by officeId and saved revision (obtained from doc.read or sheet.read_range). Pending suggestions block export and must be reviewed by the owner in the editor.\nDon\'t use when: Exporting the currently open document as PDF/DOCX with automatic draft save — use doc.export instead; saving edits without exporting — use doc.save instead.\nArguments: id (required officeId UUID from doc.read or sheet.read_range), revision (saved revision integer), format, and optional node for an embedded editor.\nReturns: Saved Library export metadata object with pendingSuggestions: 0 (or raw file bytes for user callers).\nSide effects: Saves the exported file into Library for the active chat. Does not accept pending suggestions.\nFails when: Throws CommandRefusal with code INPUT outside an active chat or on invalid input, ToolInputError if pending suggestions exist, or UNAVAILABLE if disabled.\nKeywords: export office file, export spreadsheet, save sheet to library, export saved revision. Examples: "Export my Budget spreadsheet to Library"; "Save a copy of this Office file to my Library".',
    input: editorExportInput,
    risk: 'local-reversible' as const,
    apply: async (input: ExportInput, caller: ExportCaller) => {
      const result = await exportFor(ports, input, caller).apply(input, caller).catch((error: unknown) => { throw refusal(error, caller); });
      if (result.bytes) return { name: result.name, mime: result.mime, bytes: result.bytes };
      const { name, reference, path, pendingSuggestions } = result as Extract<typeof result, { pendingSuggestions: number }>;
      return { name, reference, page: path, pendingSuggestions };
    },
  };
}
