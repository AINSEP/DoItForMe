import { CommandRefusal } from '@difm/commands';
import type { DocumentLibrary } from './library-ports.js';

export const maxPdfFileBytes = 64 * 1024 * 1024;
/** Counting pages reads the whole file, so very large PDFs show no count instead of slowing the list. */
export const maxCountedPdfBytes = 16 * 1024 * 1024;
export const pdfMime = 'application/pdf';
export const pdfDraftSource = 'pdf-draft';
export const pdfSignedSource = 'pdf-signed';

/** Jini's PDF library has no size limit, so the Library it reads and writes through enforces this app's. */
export function limitPdfFiles(library: DocumentLibrary): DocumentLibrary {
  return {
    ...library,
    read: async (input) => {
      if (input.limit > maxPdfFileBytes) throw new CommandRefusal('INPUT', 'The PDF viewer supports files up to 64 MB.');
      return library.read(input);
    },
    save: (input, onInsert) => library.save({ ...input, limit: maxPdfFileBytes }, onInsert),
    saveBatch: (inputs) => library.saveBatch(inputs.map((input) => ({ ...input, limit: maxPdfFileBytes }))),
  };
}
