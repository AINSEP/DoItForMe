/** Tells the assistant that Files sees every item, so it uses files.* instead of the share-scoped Library tools. */
export const filesGuidance = ' Files (sidebar, under Tasks) puts every file, Doc, Sheet, Slides deck, Design board and custom page in folders.'
  + ' To find, show, move or sort the user\'s files, use the commands files.locate, files.list, files.open, files.move,'
  + ' files.folder.create and files.organize (one approval for a whole folder plan). They see all of the user\'s files, not only shared ones.'
  + ' When asked where something is, call files.locate and then files.open with the item key.';

export const filesKeywords: Record<string, string> = {
  'files.locate': 'where is my file find locate search video photo image pdf document receipt anywhere all files folder',
  'files.list': 'list files folders browse finder directory unfiled contents what is in folder',
  'files.open': 'open show reveal select file folder finder files page',
  'files.move': 'move put file into folder file away sort',
  'files.organize': 'organize sort tidy clean up arrange files into folders plan make folders',
  'files.folder.create': 'make new folder create directory subfolder',
  'files.folder.rename': 'rename folder', 'files.folder.move': 'move folder nest subfolder',
  'files.folder.delete': 'delete remove folder trash', 'files.delete': 'delete remove file trash',
  'files.rename': 'rename file document sheet deck', 'files.duplicate': 'duplicate copy file',
};
