import { lazy } from 'react';

export { filesEs } from './files-i18n.ts';
export { openLibraryFile, readViewerContext, useViewerSession } from './viewer-session.ts';
export const FilesPage = lazy(() => import('./FilesPage.tsx'));
export const ViewerPage = lazy(() => import('./ViewerPage.tsx').then(({ ViewerPage }) => ({ default: ViewerPage })));
export const ViewerTabs = lazy(() => import('./ViewerTabs.tsx').then(({ ViewerTabs }) => ({ default: ViewerTabs })));
