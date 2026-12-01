import type { PdfApi } from '@difm/pdf';
import type { Notes } from '@difm/notes';
import { sourceReference, type SourceRef } from '../../contracts/notes.ts';
import type { Documents } from '../notes/documents.ts';
import type { PdfLibrary } from '../pdf/library.ts';
import type { DesktopLibrary } from '../library-wiring.ts';
import { readLibraryText } from '../library/text.ts';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';

export type ScopeLookup = (input: { runId: string }) => DesktopRunScope | null | undefined;
type SourcePorts = { library?: DesktopLibrary; notes: Notes; pdfs: PdfLibrary; documents: Documents; api: PdfApi };

function mayReadActionPdf({ source, scope, pdfs }: { source: SourceRef; scope: DesktopRunScope; pdfs: PdfLibrary }) {
  return Boolean(scope.pdfFileIds?.includes(source.id) && (pdfs.isShared(source) || scope.attachedFileIds?.includes(source.id)));
}

export function mayReadActionSource({ source, runId, scopeOf, pdfs }: {
  source: SourceRef; runId: string; scopeOf: ScopeLookup; pdfs: PdfLibrary;
}) {
  const scope = scopeOf({ runId });
  if (!scope) return false;
  if (source.kind !== 'note' && scope.approvedFileIds?.includes(source.id)) return true;
  if (source.kind === 'pdf') return mayReadActionPdf({ source, scope, pdfs });
  return scope.documentRefs?.includes(sourceReference(source)) === true;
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
  return async ({ source, page }: { source: SourceRef; page: number | null }): Promise<{ title: string; text: string; pageCount?: number | null }> => {
    if (source.kind === 'pdf') return readPdf({ source, page, api, pdfs });
    if (page !== null) throw new Error('Page numbers are only available for PDF sources.');
    const item = source.kind === 'document' ? library?.library.get(source) : undefined;
    if (item && library) {
      const excerpt = await readLibraryText({ ...library, item, maxChars: 480_000 });
      if (excerpt) return { title: item.name, text: excerpt.text };
    }
    const { title, body } = source.kind === 'note' ? notes.get(source) : documents.text(source);
    return { title, text: body };
  };
}

export type ReadActionSource = ReturnType<typeof bindActionSources>;

function countLines({ text }: { text: string }) {
  return (text.match(/\r\n|\r|\n/gu)?.length ?? 0) + 1;
}

export function quoteLocation({ text, quote, page }: { text: string; quote: string; page: number | null }) {
  const words = quote.trim().split(/\s+/u).map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'));
  const match = new RegExp(words.join('\\s+'), 'u').exec(text);
  if (!match) throw new Error('A proposed quote could not be found in the source. Read the excerpt again and use its wording.');
  const excerpt = match[0].replace(/\s+/gu, ' ');
  if (page !== null) return { quote: excerpt, location: `Page ${page}` };
  const first = countLines({ text: text.slice(0, match.index) });
  const last = first + countLines({ text: match[0] }) - 1;
  return { quote: excerpt, location: first === last ? `Line ${first}` : `Lines ${first}–${last}` };
}
