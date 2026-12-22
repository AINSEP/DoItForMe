export const filesGuidance = ' Folders is the workspace for organizing items by reference. Library and Media contain loose items.'
  + ' Use files.search to find folders and filed items with query for text or label for an exact label (use includeLoose true for labels across the whole catalog), files.list for folder contents, and files.locate to find any item, including loose files, from any page.'
  + ' Use files.folder.create for nested paths, files.item.add to file references, files.move with fromFolderId to move a reference, and files.item.remove to remove a reference.'
  + ' Add or remove labels with files.label.add and files.label.remove. Use files.open to switch to the single Viewer and files.back to return to its folder.'
  + ' Use the current folder and Viewer item in workspace context for “this”. To read the current text or Word file, call files.open in the Viewer first unless already open, then use files.read with the same item key. Use the PDF and Office tools for their editors.';

export const filesKeywords: Record<string, string> = {
  'files.locate': 'where is my file find locate search video photo image pdf document receipts anywhere library media',
  'files.list': 'list files folders browse directory contents what is in projects folder',
  'files.search': 'find search text contents items folders everything labeled label tag',
  'files.open': 'open show reveal view file folder viewer tab',
  'files.back': 'go back return to folder leave viewer switch folders tab',
  'files.get': 'file details metadata mime type information',
  'files.read': 'read what is in this file contents text summarize current document',
  'files.label.add': 'label tag add mark item folder',
  'files.label.remove': 'label tag remove untag item folder',
  'files.item.add': 'add put file into folder file away reference receipts',
  'files.item.remove': 'remove unfile reference keep original',
  'files.tags': 'edit change set file tags labels',
  'files.share': 'share file with assistant stop sharing make private access approval',
  'files.download': 'download export save a copy of file',
  'files.import': 'import upload add a local file into folder',
  'files.view': 'sort order inspector details picker add library media open close file tabs',
  'files.move': 'move put file into another folder file away sort',
  'files.organize': 'organize sort tidy clean up arrange files into folders plan make folders',
  'files.folder.create': 'make new folder create directory subfolder', 'files.folder.rename': 'rename folder',
  'files.folder.move': 'move folder nest subfolder', 'files.folder.delete': 'delete remove folder trash',
  'files.delete': 'delete remove file trash', 'files.rename': 'rename file document sheet deck', 'files.duplicate': 'duplicate copy file',
};
