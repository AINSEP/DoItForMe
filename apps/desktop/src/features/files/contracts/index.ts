import type { FilesReply, FilesRequest } from '@difm/contracts';
import type { LibraryImport } from '../../../contracts/library.ts';

export { backInput, fileItemKey, fileItemTypes, fileLabel, fileTags, filesCommandIds, filesHash, filesPanel, filesRequest, filesRoute, filesViewInput, FILES_CHANNELS, FILES_PANEL_ID, folderColors, folderName, getFileInput, isSourceText, itemKeyInput, itemPlacementInput, labelInput, labelTarget, libraryFileHref, openFileInput, searchInput, viewerContext, viewerItem, viewerRoute, type FileEntry, type FileFolder, type FileItemType, type FileKindLabel, type FilePreviewKind, type FilesReply, type FilesRequest, type FilesSnapshot, type FilesView, type ViewerContext } from '@difm/contracts';

// The host's browser File upload is a transport concern, not part of the viewer DTOs.
export interface FilesBridge {
  drop: (input: { files: File[]; folderId: string | null }) => Promise<LibraryImport>;
  request: <R extends FilesRequest>(input: R) => Promise<FilesReply<R>>;
  onChanged: (input: { listener: () => void }) => () => void;
}
