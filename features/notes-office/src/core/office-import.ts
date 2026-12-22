export const docsDropLabel = 'Drop DOCX, Markdown, text, PDF or image files';
export const sheetsDropLabel = 'Drop XLSX or CSV files';

export const isDocument = (file: File) => /\.(docx|md|markdown|txt|pdf|png|jpe?g|gif|webp|bmp|tiff?|avif|heic)$/iu.test(file.name) || file.type.startsWith('image/');
export const isWorkbook = (file: File) => /\.(xlsx|csv)$/iu.test(file.name);

export const documentFiles = '.docx,.md,.markdown,.txt,.pdf,image/*';
export const workbookFiles = '.xlsx,.csv';
