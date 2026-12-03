import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { PdfApi, PdfResult } from '@difm/pdf';
import type { z } from 'zod';
import type { PdfSigningBridge } from '../../contracts/pdf-signing.ts';
import type { PdfLibrary } from './library.ts';
import { appearanceKey, checkAppearance, sameSigner, updatedDraft, validateNewPages } from './signing-fields.ts';
import type { applyAgentSignature } from './signing-schemas.ts';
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

async function pageCount({ api, library, id }: { api: PdfApi; library: PdfLibrary; id: string }) {
  const file = await library.read({ id });
  if (!file) throw new Error('PDF library item is unavailable.');
  const result = value(await api.inspect(file));
  if (result.encrypted || result.signed || (result.xfa && !result.acroFormFallback) || !result.pageCount) {
    throw new Error('This PDF is protected or does not support editing.');
  }
  return result.pageCount;
}

function createPageLookup(api: PdfApi, library: PdfLibrary) {
  const counts = new Map<string, Promise<number>>();
  return (id: string) => {
    const known = counts.get(id);
    if (known) return known;
    if (counts.size >= 32) counts.delete(counts.keys().next().value!);
    const count = pageCount({ api, library, id }).catch((error: unknown) => {
      if (counts.get(id) === count) counts.delete(id);
      throw error;
    });
    counts.set(id, count);
    return count;
  };
}

type AgentApply = z.infer<typeof applyAgentSignature>;
function approvalTarget(store: ReturnType<typeof signingStore>, library: PdfLibrary, input: AgentApply) {
  const entry = sourcePdf(library, input.id);
  const draft = store.requireRevision(input);
  const field = draft.fields.find(({ id }) => id === input.fieldId);
  if (draft.signedCopy || !field || field.value || field.signer !== input.signer || field.page !== input.page
    || field.kind !== input.kind || entry.name !== input.documentName) throw new Error('The proposed signing field changed.');
  const saved = store.saved();
  if (!saved || !sameSigner(field.signer, saved.name)) throw new Error('The assigned signer must adopt and save an appearance in the PDF viewer first.');
  return appearanceKey(saved);
}

function finishSigning({ store, library, api }: { store: ReturnType<typeof signingStore>; library: PdfLibrary; api: PdfApi }) {
  return async ({ id, revision, values }: Parameters<PdfSigningBridge['finish']>[0], actor: 'user' | 'agent', signal?: AbortSignal) => {
    const draft = store.read(id);
    if (draft.signedCopy) return draft;
    store.requireRevision({ id, revision });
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
  const pages = createPageLookup(api, library);
  const update: PdfSigningBridge['update'] = async ({ id, revision, change }) => {
    sourcePdf(library, id);
    if (change.action === 'add' || change.action === 'edit') validateNewPages(change, await pages(id));
    sourcePdf(library, id);
    const result = store.write(id, updatedDraft({ current: store.requireRevision({ id, revision }), change, saved: store.saved() }));
    changed();
    return result;
  };
  const finish = finishSigning({ store, library, api });
  return {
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
    layout: async ({ id, pages }: { id: string; pages?: number[] }) => {
      sourcePdf(library, id);
      const file = await library.read({ id });
      if (!file) throw new Error('PDF library item is unavailable.');
      return value(await api.layout({ bytes: file.bytes, pages }));
    },
    update,
    adopt: ({ appearance }: Parameters<PdfSigningBridge['adopt']>[0]) => {
      checkAppearance(appearance);
      store.adopt(appearance);
      changed();
    },
    finish,
    approvalTarget: (input: AgentApply) => approvalTarget(store, library, input),
  };
}

export type PdfSigningService = ReturnType<typeof createPdfSigning>;
