import { CommandRefusal } from '@difm/commands';
export { createLibrary, librarySearchKey, type Library } from './library.js';
export { libraryKinds, libraryLinkKinds, maxLibraryFileBytes } from './ports.js';
export type {
  BlobInfo, BlobKey, LibraryBlobStore, LibraryItem, LibraryKind, LibraryLink, LibraryPage, LibraryQuery,
  LibraryRepository, StagedLibraryBlob,
} from './ports.js';

export type { LibraryFileStore, LibraryPicture, ReadWord, ScanRaster, ScanSource, ScanVision } from './ports.js';
export function libraryItem({ library, id }: { library: import('./library.js').Library; id: string }) {
  const item = library.get({ id });
  if (!item) throw new CommandRefusal('INPUT', 'Library item is unavailable.');
  return item;
}
export { boundedWord } from './scan/words.js';
export { ocrExcerpt } from './scan/excerpt.js';
export { ImageCapabilityError, type ImageProcessor } from './image-processor.js';
export { libraryEs } from './catalog.js';
export { filesEs } from './i18n/files-i18n.js';
