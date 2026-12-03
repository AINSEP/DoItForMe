export const libraryKinds = ['image', 'video', 'document', 'other'] as const;
export const libraryLinkKinds = ['task', 'chat', 'plugin'] as const;
export const maxLibraryFileBytes = 512 * 1024 * 1024;

export type LibraryKind = typeof libraryKinds[number];
export type LibraryLink = { kind: typeof libraryLinkKinds[number]; targetId: string };
export type LibraryItem = {
  id: string;
  kind: LibraryKind;
  mime: string;
  size: number;
  sha256: string;
  name: string;
  tags: string[];
  source: string;
  created: string;
  shared: boolean;
};

export type LibraryQuery = {
  query?: string;
  tag?: string;
  kinds?: readonly LibraryKind[];
  link?: LibraryLink;
  visibleToChat?: { targetId: string; source: string };
  mime?: string;
  limit?: number;
  offset?: number;
};

export type LibraryPage = { items: LibraryItem[]; more: boolean };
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
  rename: (input: { id: string; name: string }) => void;
  share: (input: { id: string; shared: boolean }) => void;
  rename: (input: { id: string; name: string }) => void;
  delete: (input: { id: string }) => void;
  hasBlob: (input: BlobKey) => boolean;
}
