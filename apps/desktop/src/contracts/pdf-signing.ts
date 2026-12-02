import type {
  PdfSignatureAppearance, PdfSigningField, PdfSigningFieldInput, PdfSigningSuggestion, PdfValue,
} from '@difm/pdf';
import type { PdfLibraryEntry } from './pdf.ts';

export const PDF_SIGNING_CHANNELS = {
  state: 'difm:pdf:sign-state',
  detect: 'difm:pdf:sign-detect',
  update: 'difm:pdf:sign-update',
  adopt: 'difm:pdf:sign-adopt',
  finish: 'difm:pdf:sign-finish',
} as const;

export const maxSigningFields = 200;
export const maxSignatureImageLength = 360_000;

export interface PdfSigningDraft {
  revision: number;
  fields: PdfSigningField[];
  appearances: Record<string, PdfSignatureAppearance>;
  signedCopy?: PdfLibraryEntry;
}

export type PdfSigningChange =
  | { action: 'add'; fields: PdfSigningFieldInput[] }
  | { action: 'edit'; fieldId: string; field: PdfSigningFieldInput }
  | { action: 'remove' | 'clear'; fieldId: string }
  | { action: 'apply'; fieldId: string; appearance?: PdfSignatureAppearance; text?: string; checked?: boolean };

export type PdfSigningTarget = { id: string; revision: number };

export interface PdfSigningBridge {
  state(input: { id: string }): Promise<{ draft: PdfSigningDraft; saved: PdfSignatureAppearance | null }>;
  detect(input: { id: string }): Promise<PdfSigningSuggestion[]>;
  update(input: PdfSigningTarget & { change: PdfSigningChange }): Promise<PdfSigningDraft>;
  adopt(input: { appearance: PdfSignatureAppearance | null }): Promise<void>;
  finish(input: PdfSigningTarget & { values?: Readonly<Record<string, PdfValue>> }): Promise<PdfSigningDraft>;
}
