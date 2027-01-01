export { notesCatalog } from './catalog.js';
export { buildNotesTools } from './search.js';
export { embeddedGuidance } from './guidance.js';
export { officeCatalog, officeRendererCommand } from './office.js';
export { documentCatalog, documentReadCommands, type DocumentSaveInput, type DocumentExportInput, type DocumentImportInput } from './document.js';

export { stickyCommands } from './stickies.js';
export { officeExportAction } from './office-export.js';
export * from './turn-guidance.js';

// The error catalog needs the same constructor as the notes adapter across peer installations.
export { OfficeError } from '@jini-ai/office/storage';
