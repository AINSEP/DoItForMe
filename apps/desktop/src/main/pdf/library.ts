import type { Library, LibraryItem, LibraryLink } from '@difm/library-media';
import type { PdfLibraryEntry } from '../../contracts/pdf.ts';
import type { LibraryFileStore } from '../composition/bridges/library-files.ts';

export type PdfLibraryFile = PdfLibraryEntry & { bytes: Uint8Array };
export const maxPdfFileBytes = 64 * 1024 * 1024;
export const pdfMime = 'application/pdf';
export const pdfDraftSource = 'pdf-draft';
const pdfSignedSource = 'pdf-signed';
type NewFile = Pick<PdfLibraryFile, 'name' | 'bytes'>;

function pdfEntry({ id, name, shared, source, created, size }: LibraryItem): PdfLibraryEntry {
  const status = shared ? 'shared' : source === pdfDraftSource ? 'draft' : 'local';
  return { id, name, status, created, size, ...(source === pdfSignedSource ? { signed: true } : {}) };
}

/** Keeps a `.pdf` extension on renamed PDFs so exports and downloads still open as PDFs. */
export function pdfFileName({ name }: { name: string }) {
  const trimmed = name.trim();
  return /\.pdf$/iu.test(trimmed) ? trimmed : `${trimmed}.pdf`;
}

function listPdfs({ library }: { library: Library }) {
  const entries: PdfLibraryEntry[] = [];
  let offset = 0;
  for (;;) {
    const { items, more } = library.list({ mime: pdfMime, offset, limit: 200 });
    entries.push(...items.map(pdfEntry));
    if (!more) return entries;
    offset += items.length;
  }
}

export function createPdfLibrary({ library, files }: { library: Library; files: LibraryFileStore }) {
  const get = ({ id }: { id: string }) => {
    const item = library.get({ id });
    return item?.mime === pdfMime ? item : undefined;
  };
  const inputFile = ({ name, bytes }: NewFile) => ({
    name,
    stage: ({ name }: { name: string }) => files.stageBytes({ name, bytes, limit: maxPdfFileBytes }),
    validate: ({ item }: { item: LibraryItem }) => {
      if (item.mime !== pdfMime) throw new Error('Choose a valid PDF document.');
    },
  });
  return {
    entry: (input: { id: string }) => {
      const item = get(input);
      return item && pdfEntry(item);
    },
    addSigned: async ({ id, file, onInsert }: { id: string; file: NewFile; onInsert: (item: LibraryItem) => void }) =>
      pdfEntry(await library.save({ ...inputFile(file), id, source: pdfSignedSource }, onInsert)),
    list: () => listPdfs({ library }),
    read: async (input: { id: string }): Promise<PdfLibraryFile | undefined> => {
      const item = get(input);
      if (!item) return;
      if (item.size > maxPdfFileBytes) throw new Error('The PDF viewer supports files up to 64 MB.');
      const bytes = await files.read({ sha256: item.sha256, limit: item.size }).catch(() => undefined);
      if (!bytes || bytes.length !== item.size) throw new Error('The stored PDF is unavailable.');
      return { ...pdfEntry(item), bytes };
    },
    share: (input: { id: string; shared: boolean }) => {
      if (!get(input)) throw new Error('PDF library item is unavailable.');
      return library.share(input);
    },
    isShared: (input: { id: string }) => get(input)?.shared === true,
    rename: async ({ id, name, authorize }: { id: string; name: string; authorize?: () => void }) => pdfEntry(await library.rename({
      id, name: pdfFileName({ name }),
      authorize: (item) => {
        if (item.mime !== pdfMime) throw new Error('PDF library item is unavailable.');
        authorize?.();
      },
    })),
    add: async ({ files: incoming, status, link }: { files: readonly NewFile[]; status: 'local' | 'draft'; link?: LibraryLink }) => {
      const source = status === 'draft' ? pdfDraftSource : 'import';
      const items = await library.saveBatch({ inputs: incoming.map((file) => ({ ...inputFile(file), source, link })) });
      return items.map(pdfEntry);
    },
  };
}

export type PdfLibrary = ReturnType<typeof createPdfLibrary>;
