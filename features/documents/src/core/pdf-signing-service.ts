import type { PdfInspection, PdfPageLayout, PdfSigningSuggestion } from '@difm/pdf';
import type { PdfSigningBridge, PdfSigningDraft, PdfSigningFillValue, PdfSigningTarget } from '@difm/contracts';

export type SigningBatch = { values?: PdfSigningFillValue[]; marks?: { fieldId?: string } };
export type SigningBatchTarget = PdfSigningTarget & { batch: SigningBatch; expectedAppearance?: string };

export type PdfSigningService = Pick<PdfSigningBridge, 'update'> & {
  state(input: { id: string }): Awaited<ReturnType<PdfSigningBridge['state']>>;
  adopt(input: Parameters<PdfSigningBridge['adopt']>[0]): void;
  inspect(id: string): Promise<PdfInspection>;
  pageCount(id: string): Promise<number | null>;
  summary(input: { id: string }): { fields: number; pending: number; signedCopyId?: string };
  detect(input: { id: string }): Promise<PdfSigningSuggestion[]>;
  layout(input: { id: string; pages?: number[]; includeRules?: boolean }): Promise<PdfPageLayout[]>;
  finish(input: Parameters<PdfSigningBridge['finish']>[0], actor: 'user' | 'agent', signal?: AbortSignal): Promise<PdfSigningDraft>;
  applyBatch(input: SigningBatchTarget): { draft: PdfSigningDraft; undo: () => void };
  finishBatch(input: SigningBatchTarget, actor: 'user' | 'agent', authorize: () => void, signal?: AbortSignal): Promise<PdfSigningDraft>;
};

export function signingFinishBlocker(draft: PdfSigningDraft) {
  if (draft.fields.some(({ required, value }) => required && !value)) return 'Complete the required fields before finishing.';
  if (!draft.fields.some(({ value }) => value?.kind === 'mark')) return 'Apply a signature or initials before finishing.';
}

export function requireReadyToFinish(draft: PdfSigningDraft) {
  const blocker = signingFinishBlocker(draft);
  if (blocker) throw new Error(blocker);
}
