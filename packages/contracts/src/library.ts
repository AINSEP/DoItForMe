import type { MediaEditState } from './media-edits.js';
import type { LibraryItem, LibraryLink, LibraryPage, LibraryQuery } from './library-model.js';
import { z } from 'zod';

import type { ExtractReview, ExtractState, FieldsSchema, ReviewSubmission, ScanEngine, ScanRange, TableSchema } from './ocr.js';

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

export type LibraryImport = { imported: number; failed: { name: string; message: string }[]; ids?: string[] };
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
  | ({ type: 'mediaReview'; previewId: string; accept: boolean } & Id)
  | ({ type: 'mediaUndo'; revision: string } & Id)
  | ({ type: 'links' } & Id)
  | ({ type: 'link' | 'unlink' } & Link)
  | ({ type: 'tags'; tags: string[] } & Id)
  | ({ type: 'share'; shared: boolean } & Id)
  | ({ type: 'ocr'; range?: ScanRange; engine: ScanEngine } & Id)
  | ({ type: 'ocr-state' } & Id)
  | ({ type: 'ocr-preview'; page: number } & Id)
  | ({ type: 'extract-fields'; range?: ScanRange; schema: FieldsSchema } & Id)
  | ({ type: 'extract-table'; range?: ScanRange; schema: TableSchema } & Id)
  | ({ type: 'extract-save'; submission: ReviewSubmission } & Id);

export interface LibraryReplies {
  list: LibraryPage;
  get: LibraryItem | null;
  text: { text: string; truncated: boolean; detail?: string; name?: string; mime?: string; size?: number; tags?: string[] } | null;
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
  ocr: { pageCount: number; pages: { page: number; hasText: boolean }[] };
  'ocr-state': ExtractState;
  'ocr-preview': { bytes: Uint8Array; width: number; height: number; text: string };
  'extract-fields': ExtractReview;
  'extract-table': ExtractReview;
  'extract-save': LibraryItem;
}

export interface LibraryPort<Upload> {
  request: <C extends LibraryCommand>(input: C) => Promise<LibraryReplies[C['type']]>;
  drop: (input: { files: Upload[] } & TaskId) => Promise<LibraryImport>;
  onChanged: (input: { listener: () => void }) => () => void;
}

export function libraryReference({ id }: Pick<LibraryItem, 'id'>) {
  return `LIB:${id}`;
}
