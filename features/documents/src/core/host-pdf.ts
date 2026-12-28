/** Counting pages reads the whole file, so very large PDFs show no count instead of slowing the list. */
export const maxCountedPdfBytes = 16 * 1024 * 1024;
