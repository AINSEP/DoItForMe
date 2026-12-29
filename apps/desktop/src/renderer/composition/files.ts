import { openRoute } from '@difm/contracts/route-location';
import { libraryFileHref } from '@difm/contracts/files';
import { readViewerContext as readFilesContext } from '@difm/library-media/react';

export { useViewerSession } from '@difm/library-media/react';

export function openLibraryFile(id: string) {
  openRoute(libraryFileHref(id));
}

function viewerSelection() {
  const selection = window.getSelection();
  const preview = document.querySelector('.difm-file-viewer-content');
  if (!selection?.anchorNode || !selection.focusNode || !preview) return;
  if (preview.contains(selection.anchorNode) && preview.contains(selection.focusNode)) return selection.toString().trim().slice(0, 300);
}

export function readViewerContext(hash: string) {
  return readFilesContext(hash, viewerSelection);
}
