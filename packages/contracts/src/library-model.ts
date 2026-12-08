export const libraryKinds = ['image', 'video', 'document', 'other'] as const;
export const libraryLinkKinds = ['task', 'chat', 'plugin'] as const;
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
