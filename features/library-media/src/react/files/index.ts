import { lazy } from 'react';

export { readViewerContext, useViewerSession } from './viewer-session.js';
export const FoldersWorkspace = lazy(() => import('./FoldersWorkspace.js').then(({ FoldersWorkspace }) => ({ default: FoldersWorkspace })));

export type { FilesUi } from './ui.js';
