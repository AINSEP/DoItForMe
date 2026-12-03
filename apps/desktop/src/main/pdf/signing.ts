import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { PdfApi, PdfInspection, PdfResult } from '@difm/pdf';
import type { PdfSigningBridge, PdfSigningDraft } from '../../contracts/pdf-signing.ts';
import type { PdfLibrary } from './library.ts';
import { checkAppearance, updatedDraft, validateNewPages } from './signing-fields.ts';
import { signingStore } from './signing-store.ts';

function value<T>(result: PdfResult<T>) {
  if (result.kind !== 'ok') throw new Error(result.message);
  return result.value;
}

function sourcePdf(library: PdfLibrary, id: string) {
  const entry = library.entry({ id });
  if (!entry) throw new Error('PDF library item is unavailable.');
  if (entry.signed) throw new Error('Open the original PDF to work on the signing draft.');
  return entry;
}

function createInspectionLookup(api: PdfApi, library: PdfLibrary) {
  const inspections = new Map<string, Promise<PdfInspection>>();
  const inspect = async (id: string) => {
    const file = await library.read({ id });
    if (!file) throw new Error('PDF library item is unavailable.');
    return value(await api.inspect(file));
  };
  return (id: string) => {
    const known = inspections.get(id);
    if (known) return known;
    if (inspections.size >= 32) inspections.delete(inspections.keys().next().value!);
    const result = inspect(id).catch((error: unknown) => {
      if (inspections.get(id) === result) inspections.delete(id);
      throw error;
    });
    inspections.set(id, result);
    return result;
  };
}

function editablePageCount({ encrypted, signed, xfa, acroFormFallback, pageCount }: PdfInspection) {
  if (encrypted || signed || (xfa && !acroFormFallback) || !pageCount) {
    throw new Error('This PDF is protected or does not support editing.');
  }
  return pageCount;
}

export function requireReadyToFinish(draft: PdfSigningDraft) {
  if (draft.fields.some(({ required, value }) => required && !value)) throw new Error('Complete the required fields before finishing.');
  if (!draft.fields.some(({ value }) => value?.kind === 'mark')) throw new Error('Apply a signature or initials before finishing.');
}

function finishSigning({ store, library, api }: { store: ReturnType<typeof signingStore>; library: PdfLibrary; api: PdfApi }) {
  return async ({ id, revision, values }: Parameters<PdfSigningBridge['finish']>[0], actor: 'user' | 'agent', signal?: AbortSignal) => {
    const draft = store.read(id);
    if (draft.signedCopy) return draft;
    requireReadyToFinish(store.requireRevision({ id, revision }));
    const file = await library.read({ id });
    if (!file || file.signed) throw new Error('The original PDF is unavailable.');
    const input = values && Object.keys(values).length ? value(await api.fillForm({ bytes: file.bytes, values })) : file.bytes;
    const certificate = { id: randomUUID(), sourceHash: createHash('sha256').update(file.bytes).digest('hex'), finalizedAt: new Date().toISOString() };
    const bytes = value(await api.signCopy({ bytes: input, fields: draft.fields, appearances: draft.appearances, certificate }));
    const name = file.name.replace(/\.pdf$/iu, '').slice(0, 229) + '-signed.pdf';
    await library.addSigned({ id: certificate.id, file: { name, bytes }, onInsert: (item) => {
      signal?.throwIfAborted();
      sourcePdf(library, id);
      store.commit({ id, revision, item, certificate, actor });
    } });
    return store.read(id);
  };
}

export function createPdfSigning({ db, library, api, changed }: { db: DatabaseSync; library: PdfLibrary; api: PdfApi; changed: () => void }) {
  const store = signingStore(db);
  const inspect = createInspectionLookup(api, library);
  const update: PdfSigningBridge['update'] = async ({ id, revision, change }) => {
    sourcePdf(library, id);
    if (change.action === 'add' || change.action === 'edit') validateNewPages(change, editablePageCount(await inspect(id)));
    sourcePdf(library, id);
    const result = store.write(id, updatedDraft({ current: store.requireRevision({ id, revision }), change, saved: store.saved() }));
    changed();
    return result;
  };
  const finish = finishSigning({ store, library, api });
  return {
    pageCount: async (id: string) => (await inspect(id)).pageCount,
    state: ({ id }: { id: string }) => { sourcePdf(library, id); return { draft: store.read(id), saved: store.saved() }; },
    /** Signing progress for the PDFs list. Never includes signature appearances or values. */
    summary: ({ id }: { id: string }) => {
      const { fields, signedCopy } = store.read(id);
      const pending = signedCopy ? 0 : fields.filter(({ value }) => !value).length;
      return { fields: fields.length, pending, ...(signedCopy ? { signedCopyId: signedCopy.id } : {}) };
    },
    detect: async ({ id }: { id: string }) => {
      sourcePdf(library, id);
      const file = await library.read({ id });
      if (!file) throw new Error('PDF library item is unavailable.');
      return value(await api.detectSignFields(file));
    },
    /** Text runs and blank lines (underscores and rules) with page-fraction bounds, to anchor fields. */
    layout: async ({ id, pages, includeRules }: { id: string; pages?: number[]; includeRules?: boolean }) => {
      const file = await library.read({ id });
      if (!file) throw new Error('PDF library item is unavailable.');
      return value(await api.layout({ bytes: file.bytes, pages, includeRules }));
    },
    update,
    adopt: ({ appearance }: Parameters<PdfSigningBridge['adopt']>[0]) => {
      checkAppearance(appearance);
      store.adopt(appearance);
      changed();
    },
    finish,
  };
}

export type PdfSigningService = ReturnType<typeof createPdfSigning>;
