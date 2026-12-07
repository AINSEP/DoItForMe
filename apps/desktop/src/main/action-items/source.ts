import { ToolInputError } from '@jini-ai/core';
import { workspaceFileGrants } from '../workspace-files.ts';
import type { PdfApi } from '@difm/pdf';
import type { OfficeNotesReader, ChatScopeReader, ChatFailureReporter } from '@difm/contracts';
import { transcriptSource } from '../../contracts/library.ts';
import { sourceReference, type SourceRef } from '../../contracts/notes.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import { readLibraryText } from '../composition/bridges/library-io.ts';
import { linkedToChat, visibleItem } from '@difm/library-media/tools';
import { maxDocumentText } from '@difm/notes-office';
import type { Documents } from '@difm/notes-office';
import type { PdfLibrary } from '../pdf/library.ts';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';

export type ScopeLookup = ChatScopeReader<DesktopRunScope>;
type LibraryPorts = Pick<DesktopLibrary, 'library' | 'files' | 'readWord' | 'readExcerpt'>;
type SourcePorts = { notes: Pick<OfficeNotesReader, 'get'>; pdfs: PdfLibrary; documents: Documents; api: PdfApi; library?: LibraryPorts };

export function mayReadActionSource({ source, runId, scopeOf, pdfs, library, report }: {
  source: SourceRef; runId: string; scopeOf: ScopeLookup; pdfs: PdfLibrary; library?: LibraryPorts['library']; report?: ChatFailureReporter;
}) {
  const scope = scopeOf({ runId });
  if (!scope) return false;
  if (source.kind !== 'note' && workspaceFileGrants(scope)?.includes(source.id)) return true;
  if (source.kind === 'pdf') return mayReadPdf({ source, scope, pdfs });
  if (source.kind === 'library') return mayReadLibrarySource({ source, scope, library, report });
  return scope.documentRefs?.includes(sourceReference(source)) === true;
}

function mayReadPdf({ source, scope, pdfs }: { source: SourceRef; scope: DesktopRunScope; pdfs: PdfLibrary }) {
  return Boolean(scope.pdfFileIds?.includes(source.id) && (pdfs.isShared(source) || scope.attachedFileIds?.includes(source.id)));
}

function mayReadLibrarySource({ source, scope, library, report }: {
  source: SourceRef; scope: ReturnType<ScopeLookup>; library?: LibraryPorts['library']; report?: ChatFailureReporter;
}) {
  const chatId = scope?.libraryChatId;
  if (!chatId || !library) return false;
  const reference = sourceReference(source);
  try {
    const { id, source: origin } = visibleItem({ library, chatId, reference });
    return scope.documentRefs?.includes(reference) === true || (origin === transcriptSource && linkedToChat({ library, id, chatId }));
  } catch (error) {
    if (!(error instanceof ToolInputError)) report?.({ operation: 'actionItems.source_visibility', error });
    return false;
  }
}

async function readLibrarySource({ source, library, files, readWord, readExcerpt }: LibraryPorts & { source: SourceRef }) {
  const item = library.get(source);
  if (!item) throw new Error('This Library source is unavailable.');
  const excerpt = await readLibraryText({ item, files, readWord, readExcerpt, maxChars: maxDocumentText });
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

export function bindActionSources({ notes, pdfs, documents, api, library }: SourcePorts) {
  return async ({ source, page }: { source: SourceRef; page: number | null }): Promise<{ title: string; text: string; pageCount?: number | null; timed?: boolean }> => {
    if (source.kind === 'pdf') return readPdf({ source, page, api, pdfs });
    if (page !== null) throw new Error('Page numbers are only available for PDF sources.');
    if (source.kind === 'library') {
      if (!library) throw new Error('This Library source is unavailable.');
      return readLibrarySource({ source, ...library });
    }
    const legacyItem = source.kind === 'document' && library?.library.get(source);
    if (legacyItem && library) return readLibrarySource({ source, ...library });
    const { title, body } = source.kind === 'note' ? notes.get(source) : documents.text(source);
    return { title, text: body };
  };
}

export type ReadActionSource = ReturnType<typeof bindActionSources>;
