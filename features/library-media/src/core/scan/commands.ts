import type { ExtractReview, ExtractState, FieldsSchema, LibraryItem, OcrPage, ReviewSubmission, ScanEngine, ScanRange, TableSchema } from '@difm/contracts';

type ScanInput = { id: string; range?: ScanRange; engine: ScanEngine; signal?: AbortSignal; validate?: () => void };
type ExtractInput = { id: string; range?: ScanRange } & (
  { mode: 'fields'; schema: FieldsSchema } | { mode: 'table'; schema: TableSchema }
);
export interface ScanCommands {
  state: (input: { id: string }) => ExtractState;
  page: (input: { id: string; page: number }) => OcrPage | null;
  pages: (input: { id: string }) => { page: number; engine: ScanEngine }[];
  scan: (input: ScanInput) => Promise<{ pageCount: number; pages: { page: number; hasText: boolean }[] }>;
  extract: (input: ExtractInput) => ExtractReview;
  preview: (input: { id: string; page: number }) => Promise<{ bytes: Uint8Array; width: number; height: number; text: string }>;
  save: (input: { id: string; submission: ReviewSubmission }) => Promise<LibraryItem>;
}
