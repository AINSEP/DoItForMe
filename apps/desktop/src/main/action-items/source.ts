import { workspaceFileGrants } from '../workspace-files.ts';
import type { PdfApi } from '@difm/pdf';
import type { Notes } from '@difm/notes';
import { transcriptSource } from '../../contracts/library.ts';
import { sourceReference, type SourceRef } from '../../contracts/notes.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import { readLibraryText } from '../composition/bridges/library-io.ts';
import { linkedToChat, visibleItem } from '@difm/library-media/tools';
import { maxDocumentText } from '../notes/adapters/file-import.ts';
import type { Documents } from '../notes/documents.ts';
import type { PdfLibrary } from '../pdf/library.ts';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';

export type ScopeLookup = (input: { runId: string }) => DesktopRunScope | null | undefined;
type LibraryPorts = Pick<DesktopLibrary, 'library' | 'files' | 'readWord'>;
type SourcePorts = { notes: Notes; pdfs: PdfLibrary; documents: Documents; api: PdfApi; library?: LibraryPorts };

export function mayReadActionSource({ source, runId, scopeOf, pdfs, library }: {
  source: SourceRef; runId: string; scopeOf: ScopeLookup; pdfs: PdfLibrary; library?: LibraryPorts['library'];
}) {
  const scope = scopeOf({ runId });
  if (!scope) return false;
  if (source.kind !== 'note' && workspaceFileGrants(scope)?.includes(source.id)) return true;
  if (source.kind === 'pdf') return mayReadPdf({ source, scope, pdfs });
  if (source.kind === 'library') return mayReadLibrarySource({ source, scope, library });
  return scope.documentRefs?.includes(sourceReference(source)) === true;
}

function mayReadPdf({ source, scope, pdfs }: { source: SourceRef; scope: DesktopRunScope; pdfs: PdfLibrary }) {
  return Boolean(scope.pdfFileIds?.includes(source.id) && (pdfs.isShared(source) || scope.attachedFileIds?.includes(source.id)));
}

function mayReadLibrarySource({ source, scope, library }: {
  source: SourceRef; scope: ReturnType<ScopeLookup>; library?: LibraryPorts['library'];
}) {
  const chatId = scope?.libraryChatId;
  if (!chatId || !library) return false;
  const reference = sourceReference(source);
  try {
    const { id, source: origin } = visibleItem({ library, chatId, reference });
    return scope.documentRefs?.includes(reference) === true || (origin === transcriptSource && linkedToChat({ library, id, chatId }));
  } catch { return false; }
}

async function readLibrarySource({ source, library, files, readWord }: LibraryPorts & { source: SourceRef }) {
  const item = library.get(source);
  if (!item) throw new Error('This Library source is unavailable.');
  const excerpt = await readLibraryText({ item, files, readWord, maxChars: maxDocumentText });
  if (!excerpt?.text.trim()) throw new Error('Choose a Library document with readable text.');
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

function countLines({ text }: { text: string }) {
  return (text.match(/\r\n|\r|\n/gu)?.length ?? 0) + 1;
}

function cueStart({ prefix }: { prefix: string }) {
  const cue = prefix.replace(/\r\n?/gu, '\n').split(/\n[\t ]*\n/u).at(-1);
  return cue?.match(/^((?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3})[\t ]+-->[\t ]+/mu)?.[1]?.replace(',', '.');
}

export function quoteLocation({ text, quote, page, timed }: { text: string; quote: string; page: number | null; timed?: boolean }) {
  const words = quote.trim().split(/\s+/u).map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'));
  const match = new RegExp(words.join('\\s+'), 'u').exec(text);
  if (!match) throw new Error('A proposed quote could not be found in the source. Read the excerpt again and use its wording.');
  const excerpt = match[0].replace(/\s+/gu, ' ');
  if (page !== null) return { quote: excerpt, location: `Page ${page}` };
  const prefix = text.slice(0, match.index);
  const time = timed ? cueStart({ prefix }) : undefined;
  if (time) return { quote: excerpt, location: time };
  const first = countLines({ text: prefix });
  const last = first + countLines({ text: match[0] }) - 1;
  return { quote: excerpt, location: first === last ? `Line ${first}` : `Lines ${first}–${last}` };
}
