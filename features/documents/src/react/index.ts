export type { DocumentsUi } from './ports.js';
export { useDeckList } from './slides/live-decks.js';
export { pdfEs } from './pdf/pdf-i18n.js';
export { pdfsEs } from './pdfs/pdfs-i18n.js';
export { sheetsEs } from './sheets/sheets-i18n.js';
export { slidesEs } from './slides/slides-i18n.js';

export const loadPdfFile = () => import('./pdf/PdfFile.js');
export const loadPdfsPage = () => import('./pdfs/PdfsPage.js');
export const loadSlidesPage = () => import('./slides/SlidesPage.js');
export const loadDeckEmbed = () => import('./slides/DeckEmbed.js').then(({ DeckEmbed }) => ({ default: DeckEmbed }));
export const loadDeckExport = () => import('./slides/export.js');
export const loadAssetPicker = () => import('./slides/AssetPicker.js').then(({ AssetPicker }) => ({ default: AssetPicker }));
export { officeDocumentEditor } from './office-slot.js';
export { chatDeckSpec } from './slides/chat-deck.ts';
