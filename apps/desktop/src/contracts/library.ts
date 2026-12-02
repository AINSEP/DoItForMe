import type { MediaEditState } from './media-edits.ts';
import type { LibraryItem, LibraryLink, LibraryPage, LibraryQuery } from '@difm/library';

export const LIBRARY_CHANNELS = {
  changed: 'difm:library:changed',
  request: 'difm:library:request',
  drop: 'difm:library:drop',
} as const;
export const legacyDocumentSource = 'legacy-document';

export type LibraryImport = { imported: number; failed: { name: string; message: string }[] };
export type LibraryPreview = { thumbnail?: Uint8Array; seconds?: number };
type Id = { id: string };
type TaskId = { taskId?: string };
type Link = Id & { link: LibraryLink };

export type LibraryCommand =
  | { type: 'list'; filter: Omit<LibraryQuery, 'visibleToChat' | 'mime'> }
  | ({ type: 'get' } & Id)
  | ({ type: 'text' } & Id)
  | ({ type: 'pick' } & TaskId)
  | ({ type: 'delete' | 'export' } & Id)
  | ({ type: 'preview' | 'play' | 'mediaState' | 'get' } & Id)
  | ({ type: 'mediaReview'; token: string; accept: boolean } & Id)
  | ({ type: 'mediaUndo'; revision: string } & Id)
  | ({ type: 'links' } & Id)
  | ({ type: 'link' | 'unlink' } & Link)
  | ({ type: 'tags'; tags: string[] } & Id)
  | ({ type: 'share'; shared: boolean } & Id);

export interface LibraryReplies {
  list: LibraryPage;
  get: LibraryItem | null;
  text: { text: string; truncated: boolean } | null;
  pick: LibraryImport;
  delete: boolean;
  export: boolean;
  preview: LibraryPreview;
  mediaState: MediaEditState;
  mediaReview: void;
  mediaUndo: void;
  play: string;
  links: LibraryLink[];
  link: void;
  unlink: void;
  tags: void;
  share: void;
}

export interface LibraryBridge {
  request: <C extends LibraryCommand>(input: C) => Promise<LibraryReplies[C['type']]>;
  drop: (input: { files: File[] } & TaskId) => Promise<LibraryImport>;
  onChanged: (input: { listener: () => void }) => () => void;
}

export function libraryReference({ id }: Pick<LibraryItem, 'id'>) {
  return `LIB:${id}`;
}
