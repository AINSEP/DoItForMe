import type { Library, LibraryFileStore } from '@difm/library-media';
import { createSheets } from '@difm/sheets';
import { createDuckDbAnalysis, createNodeSheetCodec } from '@difm/sheets/node';
import { createDesktopSheets as createSheetsService, type DesktopSheets, type DocumentLibrary, type DocumentSave } from '@difm/documents';

export function bindDocumentLibrary({ library, files }: { library: Library; files: LibraryFileStore }): DocumentLibrary {
  const stage = ({ bytes, limit, ...input }: DocumentSave): Parameters<Library['save']>[0] => ({
    ...input, stage: ({ name }) => files.stageBytes({ name, bytes, limit }),
  });
  return {
    get: library.get, list: library.list, read: files.read, rename: library.rename, share: library.share,
    save: (input, onInsert) => library.save(stage(input), onInsert),
    saveBatch: (inputs) => library.saveBatch({ inputs: inputs.map(stage) }),
  };
}

export function createDesktopSheets(ports: { library: Library; files: LibraryFileStore }): DesktopSheets {
  const api = createSheets({ codec: createNodeSheetCodec({}), analysis: createDuckDbAnalysis({}) });
  return createSheetsService({ api, library: bindDocumentLibrary(ports) });
}

export type { DesktopSheets };
