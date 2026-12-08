export { NoteEditor, type EditorProps } from './NoteEditor.js';
export { Backlinks } from './Backlinks.js';
export { waitForLiveEditor } from './live-editor.js';
export type { NotesUi, OfficeUi, OfficeListInput, OfficeOpenInput } from './ports.js';

export const loadNotesPage = () => import('./NotesPage.js').then(({ NotesPage }) => ({ default: NotesPage }));
export const loadOfficePage = () => import('./OfficePage.js').then(({ OfficePage }) => ({ default: OfficePage }));
export const loadOfficeFile = () => import('./OfficePage.js').then(({ OfficeFileEditor }) => ({ default: OfficeFileEditor }));
export const loadTaskArtifactDraft = () => import('./TaskArtifactDraft.js').then(({ TaskArtifactDraft }) => ({ default: TaskArtifactDraft }));

export { StickiesBoard } from './stickies/StickiesBoard.js';
export { StickySearch } from './stickies/StickySearch.js';
export { StickyWindow } from './stickies/StickyWindow.js';
