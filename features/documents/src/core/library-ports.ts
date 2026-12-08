import type { LibraryItem, LibraryLink, LibraryPage, LibraryQuery, officeExportFile } from '@difm/contracts';
import type { z } from 'zod';

export type DocumentFailure = (failure: { operation: string; error: unknown }) => unknown;
export type DocumentFile = { name: string; bytes: Uint8Array };
export type DocumentSave = DocumentFile & {
  source: string; id?: string; tags?: readonly string[]; link?: LibraryLink; limit?: number;
  validate?: (input: { item: LibraryItem }) => void;
};
export type FileExporter = (
  file: DocumentFile & { mime: string }, options: { chatId?: string; signal?: AbortSignal },
) => Promise<z.infer<typeof officeExportFile>>;
export type DocumentLibrary = {
  get(input: { id: string }): LibraryItem | undefined;
  list(input: LibraryQuery): LibraryPage;
  read(input: { sha256: string; limit: number }): Promise<Uint8Array>;
  save(input: DocumentSave, onInsert?: (item: LibraryItem) => void): Promise<LibraryItem>;
  saveBatch(inputs: readonly DocumentSave[]): Promise<LibraryItem[]>;
  rename(input: { id: string; name: string; authorize?: (item: LibraryItem) => void }): Promise<LibraryItem>;
  share(input: { id: string; shared: boolean }): Promise<void>;
};
export type VisibleDocument = (input: { reference: string; chatId: string; approved?: readonly string[] }) => LibraryItem;
