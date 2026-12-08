import type { FilesBridge } from '@difm/contracts/files';

export { backInput, fileItemKey, fileItemTypes, fileLabel, fileTags, filesCommandIds, filesHash, filesPanel, filesRequest, filesRoute, filesViewInput, FILES_CHANNELS, FILES_PANEL_ID, folderColors, folderName, getFileInput, isSourceText, itemKeyInput, itemPlacementInput, labelInput, labelTarget, libraryFileHref, openFileInput, searchInput, viewerContext, viewerItem, viewerRoute, type FileEntry, type FileFolder, type FileItemType, type FileKindLabel, type FilePreviewKind, type FilesReply, type FilesRequest, type FilesSnapshot, type FilesView, type ViewerContext } from '@difm/contracts/files';

export type FilesActions = {
  run: FilesBridge<File>['request'];
  upload: FilesBridge<File>['drop'];
  onChanged: FilesBridge<File>['onChanged'];
};
