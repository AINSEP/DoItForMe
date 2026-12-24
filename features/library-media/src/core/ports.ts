import type { LibraryItem, LibraryLink, LibraryPage, LibraryQuery } from '@difm/contracts';
export { libraryKinds, libraryLinkKinds, type LibraryItem, type LibraryKind, type LibraryLink, type LibraryPage, type LibraryQuery } from '@difm/contracts';
export const maxLibraryFileBytes = 512 * 1024 * 1024;

export type BlobKey = { sha256: string };
export type BlobInfo = BlobKey & Pick<LibraryItem, 'kind' | 'mime' | 'size'>;

export interface StagedLibraryBlob {
  info: BlobInfo;
  publish: (input: Record<string, never>) => Promise<void>;
  discard: (input: Record<string, never>) => Promise<void>;
}

export interface LibraryBlobStore {
  remove: (input: BlobKey) => Promise<void>;
}

export interface LibraryRepository {
  insert: (input: { entries: readonly { item: LibraryItem; link?: LibraryLink }[]; onInsert?: (items: readonly LibraryItem[]) => void }) => void;
  get: (input: { id: string }) => LibraryItem | undefined;
  list: (input: LibraryQuery) => LibraryPage;
  links: (input: { id: string }) => LibraryLink[];
  link: (input: { id: string; link: LibraryLink }) => void;
  unlink: (input: { id: string; link: LibraryLink }) => void;
  tags: (input: { id: string; tags: string[] }) => void;
  share: (input: { id: string; shared: boolean }) => void;
  rename: (input: { id: string; name: string }) => void;
  delete: (input: { id: string }) => void;
  hasBlob: (input: BlobKey) => boolean;
}

export interface LibraryFileStore {
  blobPath: (input: BlobKey) => string;
  read: (input: BlobKey & { limit: number }) => Promise<Uint8Array>;
  stageBytes: (input: { name: string; bytes: Uint8Array; limit?: number }) => Promise<StagedLibraryBlob>;
  stageFile: (input: { name: string; filePath: string; limit?: number }) => Promise<StagedLibraryBlob>;
}

/** A picture ready for the assistant to see, or the plain reason there is none. */
export type LibraryPicture = { refusal: string } | { mime: string; bytes: Uint8Array; width: number; height: number };
export type ReadWord = (input: { bytes: Uint8Array; format: string }) => Promise<string>;
export type ScanRaster = { bytes: Uint8Array; width: number; height: number };
export type ScanSource = {
  pageCount: number;
  raster: (input: { page: number }) => Promise<ScanRaster>;
  close: () => Promise<unknown>;
};
export type ScanVision = {
  engine: () => string | null;
  start: (input: { signal: AbortSignal }) => Promise<{
    recognize: (raster: ScanRaster) => Promise<import('@difm/contracts').OcrLine[]>;
    close: () => Promise<unknown>;
  }>;
};
