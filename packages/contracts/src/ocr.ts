import { z } from 'zod';

export const maxScanPages = 24;
export const maxExtractColumns = 16;
export const maxExtractRows = 100;
export const maxExtractValue = 500;
export const scanImageMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/tiff', 'image/avif', 'image/gif', 'image/heic', 'image/heif'];
export const canScan = ({ mime }: { mime: string }) => mime === 'application/pdf' || scanImageMimes.includes(mime);
export const pageNumber = z.number().int().min(1).max(10_000);
export const pageRange = z.strictObject({ first: pageNumber, last: pageNumber })
  .refine(({ first, last }) => last >= first && last - first < maxScanPages, {
    message: `Choose up to ${maxScanPages} consecutive pages in ascending order.`,
  });
export const scanEngine = z.enum(['local', 'vision']);
const label = z.string().trim().min(1).max(100);
export const scanColumn = z.strictObject({
  name: label,
  type: z.enum(['text', 'number', 'boolean', 'date']),
  labels: z.array(label).max(8).optional(),
});
const scanColumns = z.array(scanColumn).min(1).max(maxExtractColumns)
  .refine((columns) => new Set(columns.map(({ name }) => name.normalize('NFKC').toLowerCase())).size === columns.length, {
    message: 'Use a unique name for each column.',
  });
const field = scanColumn.extend({ locate: z.enum(['label', 'firstLine']).optional() });
export const fieldsSchema = z.strictObject({
  fields: z.array(field).min(1).max(maxExtractColumns).refine((fields) => scanColumns.safeParse(fields.map(
    ({ locate: _locate, ...column }) => column,
  )).success, { message: 'Use a unique name for each field.' }),
});
export const tableSchema = z.strictObject({
  columns: scanColumns.optional(),
  stopLabels: z.array(label).max(12).optional(),
});
export const cellDecision = z.discriminatedUnion('action', [
  z.strictObject({ action: z.enum(['accept', 'reject']) }),
  z.strictObject({ action: z.literal('edit'), value: z.string().trim().min(1).max(maxExtractValue) }),
]);
export const reviewSubmission = z.strictObject({
  reviewId: z.uuid(),
  name: z.string().trim().min(1).max(210),
  decisions: z.array(z.array(cellDecision).min(1).max(maxExtractColumns)).min(1).max(maxExtractRows),
});

export type ScanColumn = z.infer<typeof scanColumn>;
export type ScanRange = z.infer<typeof pageRange>;
export type ScanEngine = z.infer<typeof scanEngine>;
export type FieldsSchema = z.infer<typeof fieldsSchema>;
export type TableSchema = z.infer<typeof tableSchema>;
export type CellDecision = z.infer<typeof cellDecision>;
export type ReviewSubmission = z.infer<typeof reviewSubmission>;
export type Region = { left: number; top: number; right: number; bottom: number };
/** `confidence` is the engine's 0 to 1 certainty for this word when it reports one. */
export type OcrWord = Region & { text: string; confidence?: number };
export type OcrLine = { text: string; words: OcrWord[] };
export type OcrPage = { page: number; engine: ScanEngine; lines: OcrLine[]; text: string };
export type ExtractCell = { raw: string; truncated?: true; source?: Region & { page: number } };
export type ExtractReview = { id: string; columns: ScanColumn[]; rows: ExtractCell[][]; pages: number[] };
export type ExtractState = {
  pageCount: number | null;
  pages: { page: number; engine: ScanEngine }[];
  review: ExtractReview | null;
  sheetId: string | null;
  visionEngine: string | null;
};
