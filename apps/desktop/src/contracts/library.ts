import type { LibraryItem, LibraryLink, LibraryPage, LibraryQuery } from '@difm/library';
import { z } from 'zod';

export const LIBRARY_CHANNELS = {
  changed: 'difm:library:changed',
  request: 'difm:library:request',
  drop: 'difm:library:drop',
} as const;
export const legacyDocumentSource = 'legacy-document';
export const transcriptSource = 'transcription';
const libraryId = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const libraryFileReference = z.string().regex(new RegExp(`^LIB:${libraryId}$`, 'u'));

export function libraryReferences({ prompt }: { prompt: string }) {
  return [...new Set(prompt.match(new RegExp(`\\bLIB:${libraryId}\\b`, 'gu')))].slice(0, 20);
}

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
  | ({ type: 'preview' | 'play' } & Id)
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
