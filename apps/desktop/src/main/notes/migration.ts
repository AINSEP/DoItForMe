export const documentLibrarySchemaV1 = `
  CREATE TABLE IF NOT EXISTS desktop_library_documents (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, format TEXT NOT NULL,
    body TEXT, bytes BLOB, CHECK ((body IS NULL) <> (bytes IS NULL))
  ) STRICT;
`;
