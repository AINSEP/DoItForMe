import { lazy } from 'react';

export { filesEs } from './files-i18n.ts';
export { openLibraryFile, readViewerContext, useViewerSession } from './viewer-session.ts';
export const FoldersWorkspace = lazy(() => import('./FoldersWorkspace.tsx').then(({ FoldersWorkspace }) => ({ default: FoldersWorkspace })));
