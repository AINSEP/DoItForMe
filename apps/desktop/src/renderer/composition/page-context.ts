import { pageEntity, pageFolderTree, pageTab } from '../../features/first-call/renderer/index.ts';

// Files and Tasks may produce page marks without knowing how the shell captures the DOM.
export const pageContextMarks = { entity: pageEntity, folderTree: pageFolderTree, tab: pageTab };
