import { bindEditorStore, bounds, cleanDocument, exportDocument, exportWorkbook, fromMarkdown, importDocx as readDocx,
  patchDocument as editDocument, patchWorkbook as editWorkbook, readDocument, readRange, toMarkdown } from '@difm/views-design/adapters';
import { validateDocx } from './office-documents.ts';

export { bindEditorStore, bounds, cleanDocument, exportDocument, exportWorkbook, fromMarkdown,
  readDocument, readRange, toMarkdown };
import { emptyWorksheet } from '@difm/documents';
export { emptyWorksheet };
export const patchWorkbook = (content: Parameters<typeof editWorkbook>[0], patch: Parameters<typeof editWorkbook>[1]) => editWorkbook(content, patch, emptyWorksheet);
export const patchDocument = (content: Parameters<typeof editDocument>[0], patch: Parameters<typeof editDocument>[1], selection?: Parameters<typeof editDocument>[3]) => editDocument(content, patch, validateDocx, selection);
export const importDocx = (bytes: Buffer) => readDocx(bytes, validateDocx);
