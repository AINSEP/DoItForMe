import type { PdfSigningBridge } from './pdf-signing.ts';
import type { PdfInspection, PdfResult, PdfValue } from '@difm/pdf';
import type { PdfAssetRequest } from '@difm/pdf/browser';

export const PDF_CHANNELS = {
  list: 'difm:pdf:list',
  changed: 'difm:pdf:changed',
  import: 'difm:pdf:import',
  read: 'difm:pdf:read',
  share: 'difm:pdf:share',
  preview: 'difm:pdf:preview',
  save: 'difm:pdf:save',
  loadAsset: 'difm:pdf:load-asset',
} as const;

export interface PdfLibraryEntry {
  readonly id: string;
  readonly name: string;
  readonly signed?: boolean;
  readonly status: 'local' | 'shared' | 'draft';
}

export type PdfEdits = { readonly id: string; readonly values?: Readonly<Record<string, PdfValue>> };

export interface PdfBridge {
  signing: PdfSigningBridge;
  onChanged: (input: { listener: () => void }) => () => void;
  list: (input: Record<string, never>) => Promise<PdfLibraryEntry[]>;
  import: (input: Record<string, never>) => Promise<PdfLibraryEntry[]>;
  read: (input: { id: string }) => Promise<{ bytes: Uint8Array; inspection: PdfResult<PdfInspection>; electronicSigned?: boolean }>;
  share: (input: { id: string; shared: boolean }) => Promise<void>;
  preview: (input: PdfEdits) => Promise<PdfResult<Uint8Array>>;
  save: (input: PdfEdits) => Promise<PdfResult<{ saved: boolean }>>;
  loadAsset: (input: PdfAssetRequest) => Promise<Uint8Array>;
}

export const pdfFileIdPattern = '[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';

export function pdfIdsInMessage({ prompt }: { prompt: string }): string[] {
  const references = prompt.matchAll(new RegExp(`\\b(?:PDF|LIB):(${pdfFileIdPattern})\\b`, 'gu'));
  return [...new Set(Array.from(references, (match) => match[1]!))];
}
