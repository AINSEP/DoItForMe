export { createSqliteNotesStorage } from './sqlite.js';
export { notesSchemaV1 } from './notes-migration.js';
export { documentLibrarySchemaV1 } from './documents-migration.js';
export { createDocuments } from './documents.js';
export { bindWordReader, validateDocx } from './word.js';
export { bindDocumentImport } from './file-import.js';
export { openNotesOffice } from './wiring.js';
export { bindOfficeCatalog, type OfficeBlock } from './office.js';

export { createSqliteStickies } from './stickies.js';
export { migrateStickies } from './notes-migration.js';
