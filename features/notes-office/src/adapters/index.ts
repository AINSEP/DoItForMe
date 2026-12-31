export { documentLibrarySchemaV1 } from './documents-migration.js';
export { createDocuments } from './documents.js';
export { readWord, validateDocx } from './word.js';
export { bindDocumentImport } from './file-import.js';
export { openNotesOffice } from './wiring.js';
export { bindOfficeCatalog, type OfficeBlock } from './office.js';

export { createLimitedNotes, createStickies } from './jini-notes.js';

export { registerNotesTrash } from './workspace-trash.ts';

// The error catalog needs the same constructor as the notes adapter across peer installations.
export { OfficeError } from '@jini-ai/office/storage';
