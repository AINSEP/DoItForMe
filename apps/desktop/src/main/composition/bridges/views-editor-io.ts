import { bindEditorStore, bounds, cleanDocument, exportDocument, exportWorkbook, fromMarkdown, importDocx as readDocx,
  patchDocument as editDocument, patchWorkbook as editWorkbook, readDocument, readRange, toMarkdown } from '@difm/views-design/adapters';

export { bindEditorStore, bounds, cleanDocument, exportDocument, exportWorkbook, fromMarkdown,
  readDocument, readRange, toMarkdown };
import { emptyWorksheet } from '@difm/documents';
export { emptyWorksheet };
export const patchWorkbook = (content: Parameters<typeof editWorkbook>[0], patch: Parameters<typeof editWorkbook>[1]) => editWorkbook(content, patch, emptyWorksheet);
export const patchDocument = (content: Parameters<typeof editDocument>[0], patch: Parameters<typeof editDocument>[1], selection?: Parameters<typeof editDocument>[3]) => editDocument(content, patch, validateDocx, selection);
export const importDocx = (bytes: Buffer) => readDocx(bytes, validateDocx);

import type { OfficeDocumentsPort, WorkbookContent } from '@difm/contracts';
import type { Worksheet } from '@difm/sheets';
import type { Library } from '@difm/library-media';
import type { DesktopNotes } from '@difm/notes-office';
import { bindOfficeCatalog, validateDocx } from './office-documents.ts';
import { libraryItem, type LibraryFileStore } from './library-files.ts';
import { bindEmbeddedEditors as bindEditors } from '@difm/views-design/adapters';

export type EmbeddedSources = {
  library: Library; files: LibraryFileStore; notes: DesktopNotes;
  officeDocuments: OfficeDocumentsPort<Worksheet, WorkbookContent['workbook']>;
};

export function bindEmbeddedEditors({ library, notes, files, ...ports }: EmbeddedSources &
  Omit<Parameters<typeof bindEditors>[0], 'files' | 'notes' | 'findLibraryItem' | 'requireLibraryItem' | 'bindOfficeCatalog'>) {
  return bindEditors({
    ...ports,
    files: { read: (input) => files.read(input), validateDocx },
    findLibraryItem: (id) => library.get({ id }),
    requireLibraryItem: (id) => libraryItem({ library, id }),
    notes: {
      get: (id) => notes.notes.get({ id }),
      update: (input) => notes.notes.update(input),
      changed: notes.changed,
      text: (id) => notes.documents.text({ id }),
      image: (id) => notes.documents.get({ id })?.image ? notes.documents.image({ id }) : undefined,
    },
    bindOfficeCatalog: (input) => bindOfficeCatalog({ ...input, db: ports.db, changed: ports.changed, library, notes }),
  });
}
export type { EmbeddedEditors } from '@difm/views-design/adapters';
