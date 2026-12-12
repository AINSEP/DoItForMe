import { lazy } from 'react';

export { readViewerContext, useViewerSession } from './viewer-session.js';
export const loadFoldersWorkspace = () => import('./FoldersWorkspace.js').then(({ FoldersWorkspace }) => ({ default: FoldersWorkspace }));
export const FoldersWorkspace = lazy(loadFoldersWorkspace);

export type { FilesUi } from './ui.js';
