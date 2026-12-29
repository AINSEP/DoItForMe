export { waitForLiveEditor } from './live-editor.js';
export type { OfficeUi, OfficeListInput, OfficeOpenInput } from './ports.js';

export const loadNoteTextEditor = () => import('./NoteTextEditor.js').then(({ NoteTextEditor }) => ({ default: NoteTextEditor }));
export const loadNotesPage = () => import('./NotesScreen.js').then(({ NotesScreen }) => ({ default: NotesScreen }));
export const loadOfficePage = () => import('./OfficePage.js').then(({ OfficePage }) => ({ default: OfficePage }));
export const loadOfficeFile = () => import('./OfficePage.js').then(({ OfficeFileEditor }) => ({ default: OfficeFileEditor }));

export { StickiesBoard, StickyWindow } from './stickies/host.js';
export { StickySearch } from './stickies/StickySearch.js';
