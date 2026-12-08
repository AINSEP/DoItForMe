import { ToolInputError } from '@jini-ai/core';
import {
  sourceReference, transcriptSource, type ChatFailureReporter, type ChatScopeReader,
  type LibraryItem, type OfficeNotesReader, type SourceRef,
} from '@difm/contracts';
import type { ReadActionSource } from '../../core/ports.ts';

type AccessScope = {
  fileGrants?: readonly string[];
  pdfFileIds?: readonly string[];
  attachedFileIds?: readonly string[];
  libraryChatId?: string;
  documentRefs?: readonly string[];
};
type ScopeLookup = ChatScopeReader<AccessScope>;
type LibraryAccess = {
  visible(input: { chatId: string; reference: string }): Pick<LibraryItem, 'id' | 'source'>;
  linked(input: { id: string; chatId: string }): boolean;
};
type LibraryText = {
  get(input: { id: string }): LibraryItem | undefined;
  readText(input: { item: LibraryItem; maxChars: number }): Promise<{
    text: string; detail?: string; pageLimitReached?: boolean; truncated?: boolean;
  } | null>;
  maxChars: number;
};
type PdfResult<T> = { kind: 'ok'; value: T } | { kind: 'unsupported' | 'invalid-input' | 'error'; message: string };
type SourcePorts = {
  notes: Pick<OfficeNotesReader, 'get'>;
  documents: { text(input: { id: string }): { title: string; body: string } };
  pdfs: { read(input: { id: string }): Promise<{ name: string; bytes: Uint8Array } | undefined> };
  api: {
    inspect(input: { bytes: Uint8Array }): Promise<PdfResult<{ pageCount: number | null }>>;
    extractText(input: { bytes: Uint8Array; pages: number[] }): Promise<PdfResult<readonly { text: string }[]>>;
  };
  library?: LibraryText;
};

export function mayReadActionSource({ source, runId, scopeOf, pdfs, library, report }: {
  source: SourceRef; runId: string; scopeOf: ScopeLookup; pdfs: { isShared(input: { id: string }): boolean }; library?: LibraryAccess; report?: ChatFailureReporter;
}) {
  const scope = scopeOf({ runId });
  if (!scope) return false;
  if (source.kind !== 'note' && scope.fileGrants?.includes(source.id)) return true;
  if (source.kind === 'pdf') return mayReadPdf({ source, scope, pdfs });
  if (source.kind === 'library') return mayReadLibrarySource({ source, scope, library, report });
  return scope.documentRefs?.includes(sourceReference(source)) === true;
}

function mayReadPdf({ source, scope, pdfs }: { source: SourceRef; scope: AccessScope; pdfs: { isShared(input: { id: string }): boolean } }) {
  return Boolean(scope.pdfFileIds?.includes(source.id) && (pdfs.isShared(source) || scope.attachedFileIds?.includes(source.id)));
}

function mayReadLibrarySource({ source, scope, library, report }: {
  source: SourceRef; scope: ReturnType<ScopeLookup>; library?: LibraryAccess; report?: ChatFailureReporter;
}) {
  const chatId = scope?.libraryChatId;
  if (!chatId || !library) return false;
  const reference = sourceReference(source);
  try {
    const { id, source: origin } = library.visible({ chatId, reference });
    return scope.documentRefs?.includes(reference) === true || (origin === transcriptSource && library.linked({ id, chatId }));
  } catch (error) {
    if (!(error instanceof ToolInputError)) report?.({ operation: 'actionItems.source_visibility', error });
    return false;
  }
}

async function readLibrarySource({ source, library }: { source: SourceRef; library: LibraryText }) {
  const item = library.get(source);
  if (!item) throw new Error('This Library source is unavailable.');
  const excerpt = await library.readText({ item, maxChars: library.maxChars });
  if (excerpt?.pageLimitReached) throw new Error('Library PDF action items read up to 10 pages at a time. Save the pages you want as a smaller Library PDF, or ask the assistant to split this PDF with pdf.split. Then run action items on the smaller copy.');
  if (!excerpt?.text.trim()) throw new Error(excerpt?.detail ?? 'Choose a Library document with readable text.');
  if (excerpt.truncated) throw new Error('Choose a shorter Library document with up to 480,000 characters.');
  return { title: item.name, text: excerpt.text, timed: ['text/vtt', 'application/x-subrip'].includes(item.mime) };
}

async function readPdf({ source, page, api, pdfs }: { source: SourceRef; page: number | null } & Pick<SourcePorts, 'api' | 'pdfs'>) {
  const file = await pdfs.read(source);
  if (!file) throw new Error('This PDF is unavailable.');
  if (page === null) {
    const result = await api.inspect(file);
    if (result.kind !== 'ok') throw new Error(result.message);
    return { title: file.name, text: '', pageCount: result.value.pageCount };
  }
  const result = await api.extractText({ bytes: file.bytes, pages: [page] });
  if (result.kind !== 'ok') throw new Error(result.message);
  return { title: file.name, text: result.value[0]?.text ?? '' };
}

export function bindActionSources({ notes, pdfs, documents, api, library }: SourcePorts): ReadActionSource {
  return async ({ source, page }) => {
    if (source.kind === 'pdf') return readPdf({ source, page, api, pdfs });
    if (page !== null) throw new Error('Page numbers are only available for PDF sources.');
    if (source.kind === 'library') {
      if (!library) throw new Error('This Library source is unavailable.');
      return readLibrarySource({ source, library });
    }
    const legacyItem = source.kind === 'document' && library?.get(source);
    if (legacyItem && library) return readLibrarySource({ source, library });
    const { title, body } = source.kind === 'note' ? notes.get(source) : documents.text(source);
    return { title, text: body };
  };
}
