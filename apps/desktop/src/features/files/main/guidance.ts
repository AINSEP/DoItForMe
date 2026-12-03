/** Tells the assistant that Files sees every item, so it uses files.* instead of the share-scoped Library tools. */
export const filesGuidance = ' Files (sidebar, under Tasks) puts every file, Doc, Sheet, Slides deck, Design board and custom page in folders.'
  + ' To find, show, move or sort the user\'s files, use the commands files.locate, files.list, files.open, files.move,'
  + ' files.folder.create and files.organize (one approval for a whole folder plan). They see all of the user\'s files, not only shared ones.'
  + ' Use files.locate and then files.open with the item key. Opening files focuses an existing viewer tab or adds one. Use tabs.list, tabs.focus, tabs.close and tabs.reorder to manage viewer tabs. Use the active viewer file and page in workspace context for references such as “this”. To read a text, code, CSV or Word file the user has open, call files.read with its key; use the relevant Office or PDF tools for PDFs, sheets and editing.';

export const filesKeywords: Record<string, string> = {
  'files.locate': 'where is my file find locate search video photo image pdf document receipt anywhere all files folder',
  'files.list': 'list files folders browse finder directory unfiled contents what is in folder',
  'files.open': 'open show reveal select view file folder finder files page viewer tab',
  'files.get': 'file details metadata mime type information',
  'files.read': 'read what is in this file contents text summarize open tab current document',
  'files.tags': 'edit change set file tags labels',
  'files.share': 'share file with assistant stop sharing make private access approval',
  'files.download': 'download export save a copy of file',
  'files.import': 'import upload add a local file into files folder',
  'files.view': 'switch change files grid view icons list sort order',
  'tabs.list': 'show list open file viewer tabs active current file',
  'tabs.focus': 'switch focus go to existing open file viewer tab',
  'tabs.close': 'close dismiss file viewer tab',
  'tabs.reorder': 'reorder move file viewer tabs before after',
  'files.move': 'move put file into folder file away sort',
  'files.organize': 'organize sort tidy clean up arrange files into folders plan make folders',
  'files.folder.create': 'make new folder create directory subfolder',
  'files.folder.rename': 'rename folder', 'files.folder.move': 'move folder nest subfolder',
  'files.folder.delete': 'delete remove folder trash', 'files.delete': 'delete remove file trash',
  'files.rename': 'rename file document sheet deck', 'files.duplicate': 'duplicate copy file',
};
