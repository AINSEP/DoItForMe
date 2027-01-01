import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry, type Approval } from '@difm/commands';
import { ToolInputError } from '@jini-ai/core';
import { approvalLifetimeMs, type LibraryItem, type PdfListEntry, type PdfViewState } from '@difm/contracts';
import { formatPdfSigningDate } from '@jini-ai/office/pdf';
import type { PdfApi, PdfSignatureAppearance, PdfSigningFieldInput, PdfSigningRect, PdfSigningSuggestion } from '@jini-ai/office/pdf';
import { createNodePdf } from '@jini-ai/office/pdf/pdfjs-node';
import { createPdfLibEdits } from '@jini-ai/office/pdf/pdf-lib';
import { PDFDocument, PDFName, PDFString, rgb, StandardFonts } from 'pdf-lib';
import { pdfSignedSource, type PdfLibrary } from '@jini-ai/office/pdf/signing';
import { createViews } from '@jini-ai/office/pdf/tools';
import { createPdfSigning } from '../../adapters/pdf-signing.js';
import type { VisibleDocument } from '../../core/library-ports.js';
import type { CommandCaller } from '../command.js';
import { registerPdfCommands } from './host.js';
import { fieldGeometry } from '../../react/pdf/field-geometry.js';

type PdfLibraryFile = NonNullable<Awaited<ReturnType<PdfLibrary['read']>>>;
const signer = 'Sam Rivera';
const saved = { kind: 'type', font: 'Allura', name: signer, initials: 'SR' } satisfies PdfSignatureAppearance;
const agent: CommandCaller = { scope: 'test', turn: 'autofill', actor: 'agent', origin: 'ai-run', chatScope: {} };
const owner: CommandCaller = { scope: 'desktop', turn: 'owner', actor: 'user', origin: 'renderer' };
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
type Field = Pick<PdfSigningFieldInput, 'kind'> & Partial<PdfSigningFieldInput>;
const intersects = (a: PdfSigningRect, b: PdfSigningRect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function agreementFixture(pages: number) {
  const doc = await PDFDocument.create();
  const agreement = doc.addPage([612, 792]);
  agreement.drawText('Autofill agreement', { x: 72, y: 735, size: 11 });
  agreement.drawText('Wide W words ______ and more', { x: 72, y: 440, size: 11 });
  const labels = ['Signed this', 'of', 'Address', 'Email', 'Phone', 'Accept terms'];
  for (const [index, label] of labels.entries()) {
    const y = 650 - index * 30;
    agreement.drawText(label, { x: 72, y, size: 11 });
    agreement.drawLine({ start: { x: 150, y }, end: { x: 345, y }, thickness: 0.6 });
  }
  for (let i = 1; i < pages; i++) doc.addPage();
  return doc.save();
}

function signingLibrary(source: PdfLibraryFile) {
  const files = new Map<string, PdfLibraryFile>([[source.id, source]]);
  const signedLinks = new Map<string, { chatId: string; item: LibraryItem }>();
  const visible: VisibleDocument = ({ reference, chatId }) => {
    const linked = signedLinks.get(reference);
    if (!linked || linked.chatId !== chatId) throw new ToolInputError({ message: 'Library item is unavailable in this chat.' });
    return linked.item;
  };
  const library = {
    entry: ({ id }: { id: string }) => files.get(id), read: async ({ id }: { id: string }) => files.get(id),
    isShared: (input: { id: string }) => input.id === source.id,
    digest: (id: string) => hash(files.get(id)!.bytes),
    addSigned: async ({ id, file, link, onInsert }: Parameters<PdfLibrary['addSigned']>[0]) => {
      const copy = { id, ...file, status: 'local', signed: true } as const;
      const item = { id, name: file.name, sha256: hash(file.bytes), source: pdfSignedSource } as LibraryItem;
      onInsert(item);
      if (link?.kind === 'chat') signedLinks.set(`LIB:${id}`, { chatId: link.targetId, item });
      files.set(id, copy);
      return copy;
    },
  } as PdfLibrary;
  return { files, library, visible };
}

async function setup(t: TestContext, fieldList: Field[], wrapSignCopy?: (signCopy: PdfApi['signCopy']) => PdfApi['signCopy'], pages = 1, supplied?: Uint8Array) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const id = randomUUID();
  db.exec('CREATE TABLE library_items (id TEXT PRIMARY KEY) STRICT');
  db.prepare('INSERT INTO library_items VALUES (?)').run(id);
  const original = supplied ?? await agreementFixture(pages);
  const source = { id, name: 'Agreement.pdf', status: 'local', bytes: original } satisfies PdfLibraryFile;
  const { files, library, visible } = signingLibrary(source);
  const noFont = async (): Promise<never> => { throw new Error('Unused.'); };
  const api = { ...createNodePdf(), inspectStructure: createPdfLibEdits({ loadFont: noFont, loadSignatureFont: noFont }).inspectStructure };
  if (wrapSignCopy) api.signCopy = wrapSignCopy(api.signCopy);
  const signing = createPdfSigning({ db, library, api, changed: () => {}, dateLocale: () => 'en-US' });
  const draft = await signing.update({ id, revision: 0, change: { action: 'add', fields: fieldList.map((field, i) => ({
    page: 1, x: 0.2, y: 0.2 + i * 0.10, width: 0.5, height: 0.06, required: true, signer, ...field,
  })) } });
  const review = Promise.withResolvers<Approval>();
  const decision = Promise.withResolvers<boolean>();
  const applied: string[] = [];
  const approvals: Approval[] = [];
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: (entry) => {
    if (entry.state === 'applied') applied.push(entry.command);
  }, approve: async (approval) => {
    approvals.push(approval);
    review.resolve(approval);
    const accepted = await decision.promise;
    if (!accepted) approval.refused?.('declined');
    return accepted;
  } });
  const shown: string[] = [];
  const view = Promise.withResolvers<void>();
  registerPdfCommands({ registry, signing, library, api, visible,
    importPdfs: async () => [], exportPdf: async () => false, loadAsset: async () => new Uint8Array(),
    readPdf: async () => source, invokeAsUser: (key, input) => registry.invoke(key, input, owner),
    navigate: (page) => { shown.push(page); }, changed: () => view.resolve() });
  const state = () => signing.state({ id }).draft;
  const target = { id, revision: draft.revision };
  const fill = (values: (string | boolean)[], name = 'pdf.fill_fields') => registry.invoke(name, { ...target,
    values: values.map((value, i) => ({ fieldId: draft.fields[i]!.id, value })) }, agent);
  return { api, db, source, files, originalHash: hash(original), registry, signing, state, draft, target, fill, review, decision, shown, view, applied, approvals };
}

async function withoutApproval<T>(run: Promise<T>, s: Awaited<ReturnType<typeof setup>>) {
  const result = await Promise.race([run, s.review.promise]);
  assert.deepEqual(s.approvals, []);
  return result;
}

async function undoFill(s: Awaited<ReturnType<typeof setup>>) {
  const revision = s.state().revision;
  assert.deepEqual((await s.registry.undo({ ...agent, turn: 'undo' })).undone, ['pdf.fill_fields']);
  assert.deepEqual(s.state().fields, s.draft.fields);
  assert.equal(s.state().revision, revision + 1);
}

test('fill_fields normalizes values without a card and undoes the whole draft revision', async (t) => {
  const s = await setup(t, [{ kind: 'text', label: 'Address' }, { kind: 'date', dateFormat: 'DD/MM/YYYY' }, { kind: 'name' },
    { kind: 'email' }, { kind: 'checkbox', required: false }, { kind: 'date' }]);
  await withoutApproval(s.fill(['100 Example St', '2024-02-29', signer, 'sam@example.com', false, '2026-12-09']), s);
  assert.equal(s.state().revision, s.draft.revision + 1);
  assert.deepEqual(s.state().fields.map(({ value }) => value?.kind === 'text' ? value.text : value?.kind === 'checkbox' && value.checked),
    ['100 Example St', '29/02/2024', signer, 'sam@example.com', false, '12/09/2026']);
  assert.equal(s.state().fields[0]?.label, 'Address');
  assert.equal(s.state().fields[0]?.page, 1);
  assert.equal(hash(s.source.bytes), s.originalHash);
  await undoFill(s);
});

test('fill_fields applies directly even when an approval would be declined', async (t) => {
  const s = await setup(t, [{ kind: 'text' }]);
  s.decision.resolve(false);
  await withoutApproval(s.fill(['100 Example St']), s);
  const value = s.state().fields[0]?.value;
  assert.equal(value?.kind, 'text');
  assert.equal(value.text, '100 Example St');
  await undoFill(s);
});

test('fill_fields rejects invalid dates before showing approval or changing any fields', async (t) => {
  const s = await setup(t, [{ kind: 'text' }, { kind: 'date' }]);
  for (const date of ['2025-02-29', '2026-04-31', '2026-13-01', 'today']) {
    await assert.rejects(withoutApproval(s.fill(['100 Example St', date]), s), /valid calendar date/u);
  }
  assert.deepEqual(s.approvals, []);
  assert.deepEqual(s.state(), s.draft);
  await withoutApproval(s.fill(['100 Example St', '12/09/2026']), s);
  const value = s.state().fields[1]?.value;
  assert.equal(value?.kind, 'text');
  assert.equal(value.text, formatPdfSigningDate('2026-12-09'));
  await undoFill(s);
});

test('fill_fields rejects a stale revision and refuses a completed field without a card', async (t) => {
  const s = await setup(t, [{ kind: 'text' }, { kind: 'text' }]);
  const first = s.draft.fields[0]!;
  const changed = await s.signing.update({ ...s.target, change: { action: 'apply', fieldId: first.id, text: 'Existing value' } });
  await assert.rejects(withoutApproval(s.fill(['100 Example St']), s), {
    code: 'INPUT',
    message: '[INPUT] The signing draft changed. Reload it and try again.',
  });
  await assert.rejects(withoutApproval(s.registry.invoke('pdf.fill_fields', { ...s.target, revision: changed.revision,
    values: [{ fieldId: s.draft.fields[1]!.id, value: 'Another value' }, { fieldId: first.id, value: 'Overwrite' }] }, agent), s), /already completed/u);
  assert.deepEqual(s.state(), changed);
  await withoutApproval(s.registry.invoke('pdf.fill_fields', { ...s.target, revision: changed.revision,
    values: [{ fieldId: s.draft.fields[1]!.id, value: 'Another value' }] }, agent), s);
  const value = s.state().fields[1]?.value;
  assert.equal(value?.kind, 'text');
  assert.equal(value.text, 'Another value');
  assert.deepEqual((await s.registry.undo(agent)).undone, ['pdf.fill_fields']);
  assert.deepEqual(s.state().fields, changed.fields);
});

test('apply_saved_signature requests approval before applying a mark', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  s.signing.adopt({ appearance: saved });
  const run = s.registry.invoke('pdf.apply_saved_signature', s.target, agent);
  const review = await Promise.race([s.review.promise, run]) as Approval;
  assert.equal(review.preview?.title, 'Apply saved signature');
  assert.deepEqual(s.state(), s.draft);
  s.decision.resolve(false);
  await assert.rejects(run, /declined/u);
  assert.deepEqual(s.state(), s.draft);
});

test('finish_signing requests approval before creating a signed copy', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  s.signing.adopt({ appearance: saved });
  const draft = await s.signing.update({ ...s.target, change: { action: 'apply', fieldId: s.draft.fields[0]!.id } });
  const run = s.registry.invoke('pdf.finish_signing', { ...s.target, revision: draft.revision }, agent);
  const review = await Promise.race([s.review.promise, run]) as Approval;
  assert.equal(review.preview?.title, 'Finish signing');
  assert.equal(s.files.size, 1);
  s.decision.resolve(true);
  await run;
  assert.ok(s.state().signedCopy);
  assert.equal(s.files.size, 2);
});

test('the finish card lists every value the signed copy will carry', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }, { kind: 'text', label: 'Address' }]);
  s.signing.adopt({ appearance: saved });
  const marked = await s.signing.update({ ...s.target, change: { action: 'apply', fieldId: s.draft.fields[0]!.id } });
  const draft = await s.signing.update({ ...s.target, revision: marked.revision,
    change: { action: 'apply', fieldId: s.draft.fields[1]!.id, text: '100 Example St' } });
  const run = s.registry.invoke('pdf.finish_signing', { ...s.target, revision: draft.revision }, agent);
  const review = await Promise.race([s.review.promise, run]) as Approval;
  assert.equal(review.preview?.rows?.length, 2);
  assert.deepEqual(review.preview?.rows?.[1], { label: 'Address · Page 1 (2)', value: '100 Example St' });
  s.decision.resolve(false);
  await assert.rejects(run, /declined/u);
  assert.equal(s.files.size, 1);
});

test('saved marks are batched, limited to eligible fields, and bound to the approved appearance', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }, { kind: 'initials', signer: '' }]);
  const apply = () => s.registry.invoke('pdf.apply_saved_signature', s.target, agent);
  await assert.rejects(apply(), /HUMAN_REQUIRED/u);
  s.signing.adopt({ appearance: saved });
  const run = apply();
  const review = await s.review.promise;
  assert.equal(review.preview?.rows?.length, 2);
  assert.ok(s.state().fields.every(({ value }) => !value));
  s.decision.resolve(true);
  await run;
  const { fields, revision } = s.state();
  assert.equal(revision, s.target.revision + 1);
  assert.deepEqual(fields.map(({ signer, value }) => [signer, value?.kind]), [[signer, 'mark'], [signer, 'mark']]);
  assert.equal(Object.keys(s.state().appearances).length, 1);
});

test('a batch does not mark unassigned lines when another party is named', async (t) => {
  const s = await setup(t, [{ kind: 'signature', label: 'Owner signature' }, { kind: 'signature', signer: 'Other Party' },
    { kind: 'signature', signer: '' }, { kind: 'initials', signer: '' }]);
  s.signing.adopt({ appearance: saved });
  const { fields } = await s.registry.invoke('pdf.signing_state', { id: s.target.id }, agent) as {
    fields: { canApplySavedSignature: boolean; canApplySavedSignatureInBatch: boolean }[];
  };
  const run = s.registry.invoke('pdf.apply_saved_signature', s.target, agent);
  const { preview } = await s.review.promise;
  s.decision.resolve(true);
  await run;
  assert.deepEqual(preview?.rows?.map(({ label }) => label), ['Owner signature · Page 1 (1)']);
  assert.deepEqual(s.state().fields.slice(1), s.draft.fields.slice(1));
  assert.deepEqual(fields.map((field) => field.canApplySavedSignature), [true, false, true, true]);
  assert.deepEqual(fields.map((field) => field.canApplySavedSignatureInBatch), [true, false, false, false]);
  assert.deepEqual(s.state().fields.slice(1), s.draft.fields.slice(1));
  const apply = (index: number) => s.registry.invoke('pdf.apply_saved_signature', {
    ...s.target, revision: s.state().revision, fieldId: s.draft.fields[index]!.id,
  }, agent);
  await assert.rejects(apply(1), /assigned signer/u);
  await apply(2);
  assert.deepEqual(s.state().fields.map(({ signer, value }) => [signer, value?.kind]),
    [[signer, 'mark'], ['Other Party', undefined], [signer, 'mark'], ['', undefined]]);
});

test('an explicitly targeted mark without a saved signature requires the operator', async (t) => {
  const s = await setup(t, [{ kind: 'signature', signer: '' }]);
  const input = { ...s.target, fieldId: s.draft.fields[0]!.id };
  for (const [id, args] of [
    ['pdf.apply_saved_signature', input],
    ['pdf.fill_and_sign', { ...input, values: [] }],
  ] as const) {
    const run = s.registry.invoke(id, args, agent);
    await assert.rejects(Promise.race([run, s.review.promise]), { code: 'HUMAN_REQUIRED', message: 'HUMAN_REQUIRED' });
  }
  assert.deepEqual(s.state(), s.draft);
  assert.equal(s.files.size, 1);
  assert.deepEqual(s.applied, []);
});

test('finish_signing checks access and revision first, then requires the actual signer before validating other input', async (t) => {
  const other = { ...saved, name: 'Other Party', initials: 'OP' };
  const s = await setup(t, [{ kind: 'text' }, { kind: 'signature' }, { kind: 'initials', signer: other.name }]);
  const finish = (input: unknown, caller = agent) => Promise.race([s.registry.invoke('pdf.finish_signing', input, caller), s.review.promise]);
  await assert.rejects(finish(s.target, { ...agent, chatScope: undefined }), /Use a PDF the user shared/u);
  await assert.rejects(finish({ ...s.target, revision: s.target.revision + 1 }), /The signing draft changed/u);
  const needsOperator = { code: 'HUMAN_REQUIRED', message: 'HUMAN_REQUIRED' };
  await assert.rejects(finish({ ...s.target, values: { Name: signer } }), needsOperator);

  s.signing.adopt({ appearance: saved });
  const partial = await s.signing.update({ ...s.target, change: { action: 'apply', fieldId: s.draft.fields[1]!.id } });
  await assert.rejects(finish({ ...s.target, revision: partial.revision }), needsOperator);
  assert.deepEqual(s.state(), partial);

  const marked = await s.signing.update({ ...s.target, revision: partial.revision,
    change: { action: 'apply', fieldId: s.draft.fields[2]!.id, appearance: other } });
  await assert.rejects(finish({ ...s.target, revision: marked.revision }), {
    code: 'INPUT', message: '[INPUT] Complete the required fields before finishing.',
  });
  assert.deepEqual(s.state(), marked);
  assert.equal(s.files.size, 1);
  assert.deepEqual(s.applied, []);
});

test('fill_and_sign needs a field ID for a required unassigned mark if even a non-mark field names another party', async (t) => {
  const s = await setup(t, [{ kind: 'signature', signer: '', label: 'Confirm this signature line' },
    { kind: 'initials', signer: '', required: false }, { kind: 'text', signer: 'Other Party', required: false }]);
  s.signing.adopt({ appearance: saved });
  let reviewed = false;
  void s.review.promise.then(() => { reviewed = true; });
  const invoke = (fieldId?: string) => s.registry.invoke('pdf.fill_and_sign', {
    ...s.target, values: [], ...(fieldId ? { fieldId } : {}),
  }, agent);
  await assert.rejects(Promise.race([invoke(), s.review.promise]), /HUMAN_REQUIRED/u);
  assert.equal(reviewed, false);
  assert.deepEqual(s.state(), s.draft);
  assert.equal(s.files.size, 1);
  const run = invoke(s.draft.fields[0]!.id);
  const { preview } = await s.review.promise;
  assert.deepEqual(preview?.rows?.map(({ label }) => label), ['Confirm this signature line · Page 1 (1)']);
  s.decision.resolve(true);
  await run;
  assert.ok(s.state().signedCopy?.signed);
  assert.equal(s.state().fields[0]?.value?.kind, 'mark');
  assert.deepEqual(s.state().fields.slice(1), s.draft.fields.slice(1));
});

test('replacing the saved signature during approval invalidates the entire batch', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }, { kind: 'initials' }]);
  s.signing.adopt({ appearance: saved });
  const failed = assert.rejects(s.registry.invoke('pdf.apply_saved_signature', s.target, agent), /CHANGED/u);
  await s.review.promise;
  s.signing.adopt({ appearance: { ...saved, font: 'Sacramento' } });
  s.decision.resolve(true);
  await failed;
  assert.deepEqual(s.state(), s.draft);
});

test('pdf.open reopens a just-saved signed copy by ID or reference in the signing chat', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  s.signing.adopt({ appearance: saved });
  const caller = { ...agent, chatScope: { libraryChatId: 'signing-chat' } };
  const run = s.registry.invoke('pdf.fill_and_sign', { ...s.target, values: [] }, caller);
  await s.review.promise;
  s.decision.resolve(true);
  const { signedCopy } = await run as { signedCopy: { id: string; name: string } };
  const route = `pdfs/${signedCopy.id}`;
  const references = [signedCopy.id, `PDF:${signedCopy.id}`, `LIB:${signedCopy.id}`, `library:${signedCopy.id}`];
  for (const id of references) {
    const { opened } = await s.registry.invoke('pdf.open', { id }, caller) as { opened: PdfListEntry };
    assert.equal(opened.id, signedCopy.id);
    assert.equal(opened.name, signedCopy.name);
    assert.equal(opened.signed, true);
    assert.equal(opened.pages, 1);
  }
  assert.deepEqual(s.shown, references.map(() => route));
  await assert.rejects(s.registry.invoke('pdf.open', { id: references[2] },
    { ...caller, chatScope: { libraryChatId: 'other-chat' } }), /made available in this conversation/u);
  assert.deepEqual(s.shown, references.map(() => route));
});

test('fill_and_sign approves one plan, saves a real signed copy, and leaves original bytes intact', async (t) => {
  const s = await setup(t, [{ kind: 'text', label: 'Address' }, { kind: 'date', dateFormat: 'MM/DD/YYYY' }, { kind: 'signature' }, { kind: 'initials' }]);
  s.signing.adopt({ appearance: saved });
  const run = s.fill(['100 Example St', '2026-12-09'], 'pdf.fill_and_sign');
  const { command, preview } = await s.review.promise;
  assert.equal(command, 'pdf.fill_and_sign');
  assert.equal(preview?.rows?.length, 4);
  assert.deepEqual(s.state(), s.draft);
  assert.equal(s.files.size, 1);
  s.decision.resolve(true);
  await run;
  const { signedCopy, fields } = s.state();
  assert.ok(signedCopy?.signed);
  const readState = await s.registry.invoke('pdf.signing_state', { id: signedCopy.id }, owner) as { finalized?: boolean };
  assert.equal(readState.finalized, true);
  assert.ok(fields.every(({ value }) => value));
  assert.equal(hash(s.source.bytes), s.originalHash);
  const bytes = s.files.get(signedCopy.id)!.bytes;
  assert.notEqual(hash(bytes), s.originalHash);
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1);
  const text = await s.api.extractText({ bytes });
  assert.equal(text.kind, 'ok');
  assert.match(text.value[0]!.text, /100 Example St/u);
  assert.match(text.value[0]!.text, /12\/09\/2026/u);
  assert.match(text.value[0]!.text, /Sam Rivera/u);
  assert.match(text.value[0]!.text, /\bSR\b/u);
  const audit = s.db.prepare('SELECT * FROM pdf_signing_audit').get();
  assert.equal(audit?.actor, 'agent');
  assert.equal(audit?.source_sha256, s.originalHash);
  assert.equal(audit?.signed_sha256, hash(bytes));
});

test('a draft edit during signed-copy rendering prevents finalization without leaving partial values or a copy', async (t) => {
  const rendering = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const s = await setup(t, [{ kind: 'text' }, { kind: 'signature' }], (signCopy) => async (input) => {
    rendering.resolve();
    await resume.promise;
    return signCopy(input);
  });
  s.signing.adopt({ appearance: saved });
  const failure = assert.rejects(s.fill(['100 Example St'], 'pdf.fill_and_sign'), /draft changed/u);
  await s.review.promise;
  s.decision.resolve(true);
  await rendering.promise;
  const edited = await s.signing.update({ ...s.target, change: { action: 'signer', signer } });
  resume.resolve();
  await failure;
  assert.deepEqual(s.state(), edited);
  assert.equal(s.files.size, 1);
  assert.equal(s.db.prepare('SELECT id FROM pdf_signing_audit').get(), undefined);
  assert.equal(hash(s.source.bytes), s.originalHash);
});

test('no-mark setup waits for owner artwork, exposes no agent artwork input, then returns to the same turn', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  const caller: CommandCaller = { ...agent, signal: new AbortController().signal, chatScope: {
    chooseInChat: async ({ options }) => {
      assert.deepEqual(options?.map(({ value }) => value), ['create', 'stop']);
      return { choice: 'create' };
    },
  } };
  const request = s.registry.invoke('pdf.create_signature', s.target, caller);
  await s.view.promise;
  const { signatureRequest } = await s.registry.invoke('pdf.view_state', { id: s.target.id }, caller) as PdfViewState;
  assert.ok(signatureRequest);
  assert.deepEqual(s.shown, [`pdfs/${s.target.id}`]);
  const answer = { id: s.target.id, requestId: signatureRequest.requestId, appearance: saved };
  await assert.rejects(s.registry.invoke('pdf.signingRespond', answer, caller), /HUMAN_REQUIRED/u);
  await s.registry.invoke('pdf.signingRespond', answer, owner);
  assert.deepEqual(await request, { status: 'saved' });
  assert.deepEqual(s.signing.state(s.target).saved, saved);
  assert.deepEqual(s.state(), s.draft);
});

test('the viewer rejects a signature response after the two-minute prompt expires', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const caller: CommandCaller = { ...agent, signal: new AbortController().signal, chatScope: {
    chooseInChat: async () => ({ choice: 'create' }),
  } };
  const request = s.registry.invoke('pdf.create_signature', s.target, caller);
  await s.view.promise;
  const readView = () => s.registry.invoke('pdf.view_state', { id: s.target.id }, caller) as Promise<PdfViewState>;
  const { signatureRequest } = await readView();
  assert.ok(signatureRequest);
  t.mock.timers.tick(approvalLifetimeMs - 1);
  assert.deepEqual((await readView()).signatureRequest, signatureRequest);
  t.mock.timers.tick(1);
  assert.equal((await readView()).signatureRequest, undefined);
  assert.deepEqual(await request, { status: 'cancelled' });
  const answer = { id: s.target.id, requestId: signatureRequest.requestId, appearance: saved };
  await assert.rejects(s.registry.invoke('pdf.signingRespond', answer, owner), { code: 'INPUT' });
  assert.equal(s.signing.state(s.target).saved, null);
  assert.deepEqual(s.state(), s.draft);
});

test('first signing on a flat PDF can adopt a mark and retry the same placement', async (t) => {
  const s = await setup(t, []);
  const caller: CommandCaller = { ...agent, signal: new AbortController().signal, chatScope: {
    chooseInChat: async () => ({ choice: 'create' }),
  } };
  const rows = await s.registry.invoke('pdf.find_text', { id: s.target.id }, caller) as { blankId?: string }[];
  const blankId = rows.find((row) => row.blankId)?.blankId;
  assert.ok(blankId);
  const sign = () => s.registry.invoke('pdf.fill_and_sign', { ...s.target, placements: [{ blankId, kind: 'signature' }] }, caller);
  await assert.rejects(sign(), { code: 'HUMAN_REQUIRED', message: /pdf.create_signature/u });
  const request = s.registry.invoke('pdf.create_signature', s.target, caller);
  await s.view.promise;
  const { signatureRequest } = await s.registry.invoke('pdf.view_state', { id: s.target.id }, caller) as PdfViewState;
  assert.ok(signatureRequest);
  await s.registry.invoke('pdf.signingRespond', { id: s.target.id, requestId: signatureRequest.requestId, appearance: saved }, owner);
  assert.deepEqual(await request, { status: 'saved' });
  assert.deepEqual(s.state(), s.draft);
  s.decision.resolve(true);
  await sign();
  assert.ok(s.state().signedCopy);
  assert.equal(s.files.size, 2);
});

test('choosing to stop without a saved mark does not create a viewer request or write an appearance', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  const caller: CommandCaller = { ...agent, signal: new AbortController().signal, chatScope: {
    chooseInChat: async () => ({ choice: 'stop' }),
  } };
  assert.deepEqual(await s.registry.invoke('pdf.create_signature', s.target, caller), { status: 'cancelled' });
  assert.equal(s.signing.state(s.target).saved, null);
  assert.deepEqual(s.state(), s.draft);
  assert.deepEqual(s.shown, []);
});

test('pdf.set_view shows and hides the panel independently of the current tab and zoom', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  const target = { id: s.target.id };
  await s.registry.invoke('pdf.set_view', { ...target, panel: 'sign', panelOpen: true, zoom: 200 }, agent);
  await s.registry.invoke('pdf.set_view', { ...target, panelOpen: false }, agent);
  const view = await s.registry.invoke('pdf.view_state', target, agent) as PdfViewState;
  assert.equal(view.panelOpen, false);
  assert.equal(view.panel, 'sign');
  assert.equal(view.zoom, 200);
});

test('the renderer can open file actions and collapse the PDF sheet through the same view command', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  const target = { id: s.target.id };
  const opened = await s.registry.invoke('pdf.set_view', { ...target, panel: 'actions' }, owner) as PdfViewState;
  assert.equal(opened.panelOpen, true);
  assert.equal(opened.panel, 'actions');
  await s.registry.invoke('pdf.set_view', { ...target, panelOpen: false }, owner);
  const closed = await s.registry.invoke('pdf.view_state', target, agent) as PdfViewState;
  assert.deepEqual(closed, { ...opened, panelOpen: false });
});

test('the viewer persists moves and resizes through pdf.update_field and adopts the returned revision', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  const field = s.draft.fields[0]!;
  const { id: fieldId, value: _value, ...input } = field;
  const edit = (revision: number, geometry: ReturnType<typeof fieldGeometry>) => s.registry.invoke('pdf.signingEdit', {
    id: s.target.id, revision, change: { action: 'edit', fieldId, field: { ...input, ...geometry } },
  }, owner) as Promise<typeof s.draft>;
  const moved = fieldGeometry(field, 'move', 0.1, -0.05);
  const next = await edit(s.draft.revision, moved);
  assert.equal(next.revision, s.draft.revision + 1);
  assert.deepEqual(next.fields[0], { ...field, ...moved });
  const resized = fieldGeometry(next.fields[0]!, 'resize', 0.13, 0.07);
  await assert.rejects(edit(s.draft.revision, resized), /draft changed/u);
  assert.deepEqual(s.state(), next);
  const done = await edit(next.revision, resized);
  assert.equal(done.revision, next.revision + 1);
  assert.deepEqual(s.state().fields[0], { ...field, ...resized });
  assert.equal(s.applied.filter((command) => command === 'pdf.update_field').length, 2);
});

test('jump requests win over stale scroll observations and subsequent manual scroll is readable by the agent', async (t) => {
  const s = await setup(t, [{ kind: 'signature', page: 5 }], undefined, 7);
  const id = s.target.id;
  const read = () => s.registry.invoke('pdf.view_state', { id }, agent) as Promise<PdfViewState>;
  assert.equal((await read()).page, 1);
  const jump = await s.registry.invoke('pdf.set_view', { id, page: 5 }, agent) as PdfViewState;
  await s.registry.invoke('pdf.observe_page', { id, page: 2, pageNavigation: jump.pageNavigation - 1 }, owner);
  assert.equal((await read()).page, 5);
  await s.registry.invoke('pdf.observe_page', { id, page: 6, pageNavigation: jump.pageNavigation }, owner);
  assert.equal((await read()).page, 6);
  const { id: field } = s.draft.fields[0]!;
  assert.equal((await s.registry.invoke('pdf.set_view', { id, focusedFieldId: field }, agent) as PdfViewState).page, 5);
});

test('the sheet remembers its resized height without carrying an open tab to a new file', () => {
  let saved: number | undefined;
  const preference = { read: () => saved, write: (height: number) => { saved = height; } };
  const views = createViews(() => {}, preference);
  assert.equal(views.read('one').sheetHeight, 40);
  assert.equal(views.read('one').panelOpen, false);
  views.update('one', { sheetHeight: 62, panel: 'tags', panelOpen: true });
  views.update('one', { panelOpen: false });
  assert.equal(views.read('one').panel, 'tags');
  assert.equal(views.read('one').sheetHeight, 62);
  assert.equal(views.read('two').panelOpen, false);
  assert.equal(createViews(() => {}, preference).read('two').sheetHeight, 62);
});

test('flat agreement places and fills the known blanks without a card or a signature', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  s.signing.adopt({ appearance: saved });
  const find = await s.registry.invoke('pdf.find_text', { id: s.target.id }, agent) as { blankId?: string; bounds: { y: number } }[];
  const blanks = find.filter((row) => row.blankId);
  assert.equal(blanks.length, 7);
  const values = [
    { kind: 'date', label: 'Signed this', value: 'Dec 9, 2026', dateFormat: 'MM/DD/YYYY' },
    { kind: 'name', label: 'Name', value: signer },
    { kind: 'text', label: 'Address', value: '100 Example St' },
    { kind: 'email', label: 'Email', value: 'sam@example.com' },
    { kind: 'text', label: 'Phone', value: '555-0100' },
    { kind: 'checkbox', label: 'Accept terms', value: true },
  ];
  const placements = values.map((value, index) => ({ ...value, blankId: blanks[index]!.blankId, signer }));
  assert.equal(s.state().fields.length, 1);
  await withoutApproval(s.registry.invoke('pdf.fill_fields', { ...s.target, placements }, agent), s);
  const { fields } = s.state();
  assert.equal(fields[0]?.value, undefined);
  assert.equal(fields.length, 7);
  assert.equal(s.state().revision, s.target.revision + 1);
  assert.equal(fields[3]?.value?.kind === 'text' && fields[3].value.text, '100 Example St');
  assert.deepEqual((await s.registry.undo(agent)).undone, ['pdf.fill_fields']);
  assert.deepEqual(s.state().fields, s.draft.fields);
});

test('placed agreement text starts at the blank and sits 1–2 points above it, with an opt-in certificate', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  s.signing.adopt({ appearance: saved });
  const find = await s.registry.invoke('pdf.find_text', { id: s.target.id, query: 'Address' }, agent) as { blankId?: string; source: string; bounds: { x: number } }[];
  const underscore = find.find(({ source }) => source === 'underscore');
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  assert.ok(underscore);
  assert.ok(Math.abs(underscore.bounds.x * 612 - 72 - font.widthOfTextAtSize('Wide W words ', 11)) < 1);
  const blankId = find.filter((row) => row.blankId)[2]?.blankId;
  assert.ok(blankId);
  const run = s.registry.invoke('pdf.fill_and_sign', { ...s.target, includeCertificate: true,
    placements: [{ blankId, kind: 'text', label: 'Address', value: '100 Example St', signer }] }, agent);
  assert.match((await s.review.promise).preview?.detail ?? '', /certificate/u);
  s.decision.resolve(true);
  await run;
  const { bytes } = s.files.get(s.state().signedCopy!.id)!;
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
  const layout = await s.api.layout({ bytes, pages: [1] });
  assert.equal(layout.kind, 'ok');
  const address = layout.value[0]!.text.find(({ text }) => text === '100 Example St');
  assert.ok(address);
  assert.ok(Math.abs(address.x * 612 - 150) < 0.5);
  // The PDF.js text extent ends at the actual rendered baseline.
  const separation = 792 - (address.y + address.height) * 792 - 590;
  assert.ok(separation >= 1 && separation <= 2, `separation ${separation}pt`);
  assert.ok(Math.abs(address.height * 792 - 11) < 0.5);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS count FROM pdf_signing_audit').get()?.count, 1);
});

test('remove field and undo restores the exact placed field without overwriting newer changes', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }]);
  const field = s.draft.fields[0]!;
  await s.registry.invoke('pdf.remove_field', { ...s.target, fieldId: field.id }, owner);
  assert.deepEqual(s.state().fields, []);
  await s.registry.invoke('pdf.undo_remove_field', { id: s.target.id, fieldId: field.id }, owner);
  assert.deepEqual(s.state().fields, [field]);
  await s.registry.invoke('pdf.remove_field', { id: s.target.id, revision: s.state().revision, fieldId: field.id }, agent);
  assert.deepEqual((await s.registry.undo(agent)).undone, ['pdf.remove_field']);
  assert.deepEqual(s.state().fields, [field]);
  await s.registry.invoke('pdf.remove_field', { id: s.target.id, revision: s.state().revision, fieldId: field.id }, owner);
  await s.signing.update({ id: s.target.id, revision: s.state().revision, change: { action: 'add', fields: [{ ...field, x: 0.3 }] } });
  await assert.rejects(s.registry.invoke('pdf.undo_remove_field', { id: s.target.id, fieldId: field.id }, owner), /draft changed/u);
  assert.equal(s.state().fields[0]?.x, 0.3);
});

test('a supplied invalid date on a flat PDF returns INPUT instead of defaulting to today', async (t) => {
  const s = await setup(t, []);
  const rows = await s.registry.invoke('pdf.find_text', { id: s.target.id }, agent) as { blankId?: string }[];
  const blankId = rows.find((row) => row.blankId)?.blankId;
  assert.ok(blankId);
  s.decision.resolve(false);
  for (const command of ['pdf.fill_fields', 'pdf.fill_and_sign']) {
    await assert.rejects(s.registry.invoke(command, { ...s.target,
      placements: [{ blankId, kind: 'date', value: '13/45/2026', signer }] }, agent),
    { code: 'INPUT', message: /valid calendar date/u });
  }
  assert.deepEqual(s.state(), s.draft);
});

test('calendar input accepts clear formats, uses locale when unspecified, and rejects impossible dates', () => {
  for (const display of ['12/09/2026', 'Dec 9 2026', 'Dec 9, 2026', 'December 9, 2026', '2026-12-09']) {
    assert.equal(formatPdfSigningDate(display, undefined, 'en-US'), '12/09/2026');
  }
  assert.equal(formatPdfSigningDate('9 December 2026', 'DD/MM/YYYY'), '09/12/2026');
  assert.equal(formatPdfSigningDate('2026-12-09', undefined, 'en-GB'), '09/12/2026');
  assert.throws(() => formatPdfSigningDate('02/29/2026', undefined, 'en-US'), /valid calendar date/u);
});

async function w9Fixture() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612,792]);
  const form = doc.getForm();
  const prefix = 'topmostSubform[0].Page1[0].';
  const name = (suffix: string) => prefix + suffix + '[0]';
  function text(suffix: string, y: number, label?: string, x = 45, width = 250) {
    if (label) page.drawText(label, { x, y: y + 24, size: 10 });
    const field = form.createTextField(name(suffix));
    field.addToPage(page, { x, y, width, height: 18 });
    return field;
  }
  text('f1_01', 705, 'Name (as shown on your income tax return)');
  const address = text('f1_02', 640, 'Ignore this earlier label');
  address.acroField.dict.set(PDFName.of('TU'), PDFString.of('Address (number, street)'));
  address.acroField.dict.set(PDFName.of('Alt'), PDFString.of('Other address label'));
  const city = text('f1_03', 575, 'Ignore this earlier label');
  city.acroField.dict.set(PDFName.of('Alt'), PDFString.of('City, state, and ZIP code'));
  const check = form.createCheckBox(name('c1_01'));
  check.addToPage(page, { x: 45, y: 525, width: 11, height: 11 });
  page.drawText('Individual', { x: 61, y: 526, size: 10 });
  text('f1_11', 425, undefined, 45, 25);
  text('f1_12', 425, undefined, 75, 21);
  text('f1_13', 425, undefined, 101, 30);
  text('f1_14', 325);
  return { bytes: await doc.save(), name };
}

test('fill and sign shows readable native-field review rows on a generated W-9', async (t) => {
  const { bytes, name } = await w9Fixture();
  const s = await setup(t, [{ kind: 'signature' }], undefined, 1, bytes);
  s.signing.adopt({ appearance: saved });
  const values = {
    [name('f1_01')]: signer, [name('f1_02')]: '100 Example St', [name('f1_03')]: 'Example, CA 90000',
    [name('c1_01')]: true, [name('f1_11')]: '000', [name('f1_12')]: '00', [name('f1_13')]: '0000',
    [name('f1_14')]: 'Optional note',
  };
  const state = await s.registry.invoke('pdf.signing_state', { id: s.target.id }, agent) as {
    acroFormFields: { name: string; label: string }[];
  };
  assert.equal(state.acroFormFields.find((field) => field.name === name('f1_01'))?.label,
    'Name (as shown on your income tax return)');
  const rejected = assert.rejects(s.registry.invoke('pdf.fill_and_sign', {
    ...s.target, values: [], formValues: values, formLabels: { [name('f1_14')]: 'Additional note' },
  }, agent), /declined/u);
  const card = await s.review.promise;
  const visible = JSON.stringify(card.preview);
  assert.doesNotMatch(visible, /topmostSubform/u);
  assert.match(visible, /Checked/u);
  assert.deepEqual(card.preview?.rows?.slice(-6), [
    { label: 'Name (as shown on your income tax return)', value: signer },
    { label: 'Address (number, street)', value: '100 Example St' },
    { label: 'City, state, and ZIP code', value: 'Example, CA 90000' },
    { label: 'Individual', value: 'Checked' },
    { label: 'Social security number', value: '000-00-0000' },
    { label: 'Additional note', value: 'Optional note' },
  ]);
  assert.match(JSON.stringify(card.payload), /topmostSubform/u, 'Raw payload is preserved for disclosure');
  s.decision.resolve(false);
  await rejected;
});

async function w9SigningRow(rowHeight = 30) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  page.drawText('Form W-9', { x: 72, y: 730, size: 18 });
  page.drawText('Sign Here', { x: 45, y: 306, size: 10 });
  page.drawText('Signature of U.S. person', { x: 100, y: 306, size: 10 });
  page.drawText('Date', { x: 408, y: 306, size: 10 });
  for (const y of [298 + rowHeight, 298]) page.drawLine({ start: { x: 45, y }, end: { x: 570, y } });
  page.drawText('Privacy notice', { x: 72, y: 280, size: 12 });
  return pdf.save();
}

test('a generated W-9 detects blank signature and date space on their printed row', async (t) => {
  const s = await setup(t, [], undefined, 1, await w9SigningRow());
  const { suggestions } = await s.registry.invoke('pdf.detect_sign_fields', { id: s.target.id }, agent) as { suggestions: PdfSigningSuggestion[] };
  assert.deepEqual(suggestions.map(({ kind, label }) => [kind, label]), [['signature', 'Signature of U.S. person'], ['date', 'Date']]);
  const original = await s.api.layout(s.source);
  assert.equal(original.kind, 'ok');
  for (const [index, field] of suggestions.entries()) {
    const label = original.value[0]!.text.find(({ text }) => text === field.label)!;
    assert.ok(field.x >= label.x + label.width, 'the field starts to the right of the full label');
    assert.ok(field.y <= label.y + label.height && field.y + field.height >= label.y, 'the field is on the label row');
    assert.ok(original.value[0]!.text.every((box) => !intersects(field, box)));
    assert.ok(suggestions.slice(0, index).every((other) => !intersects(field, other)));
  }
  assert.ok(suggestions[0]!.height * 792 >= 30 * 0.6);
});

test('AI-placed W-9 signature and date avoid every text box and render clear of their labels', async (t) => {
  const rowHeight = 48;
  const s = await setup(t, [], undefined, 1, await w9SigningRow(rowHeight));
  const original = await s.api.layout(s.source);
  assert.equal(original.kind, 'ok');
  const printed = original.value[0]!.text;
  const [signature, date] = ['Signature of U.S. person', 'Date'].map((label, index) => {
    const box = printed.find(({ text }) => text === label)!;
    return { kind: index ? 'date' : 'signature', page: 1, x: box.x, y: box.y, width: index ? 0.17 : 0.28,
      height: Math.max(0.01, box.height), label, signer, required: true };
  });
  const placed = await s.registry.invoke('pdf.add_fields', { ...s.target, fields: [signature, date] }, agent) as typeof s.draft;
  for (const field of placed.fields) {
    const label = printed.find(({ text }) => text === field.label)!;
    assert.ok(field.x >= label.x + label.width);
    assert.ok(field.y <= label.y + label.height && field.y + field.height >= label.y);
    assert.ok(printed.every((box) => !intersects(field, box)), field.kind);
  }
  assert.ok(placed.fields[0]!.height * 792 >= rowHeight * 0.6);
  assert.ok(!intersects(placed.fields[0]!, placed.fields[1]!));

  s.signing.adopt({ appearance: saved });
  const dateField = placed.fields[1]!;
  const moved = await s.registry.invoke('pdf.update_field', { id: s.target.id, revision: placed.revision,
    fieldId: dateField.id, changes: { x: date!.x + 0.005, y: date!.y } }, agent) as typeof s.draft;
  const adjusted = moved.fields[1]!;
  assert.ok(adjusted.x >= printed.find(({ text }) => text === 'Date')!.x);
  assert.ok(printed.every((box) => !intersects(adjusted, box)));
  const finished = s.registry.invoke('pdf.fill_and_sign', { id: s.target.id, revision: moved.revision,
    values: [{ fieldId: placed.fields[1]!.id, value: '2026-12-09' }] }, agent);
  await s.review.promise;
  s.decision.resolve(true);
  await finished;
  const output = await s.api.layout({ bytes: s.files.get(s.state().signedCopy!.id)!.bytes });
  assert.equal(output.kind, 'ok');
  const marks = output.value[0]!.text.filter(({ text }) => text.includes(signer) || text.includes('12/09/2026'));
  assert.equal(marks.length, 2);
  assert.ok(marks.every((mark) => printed.every((box) => !intersects(mark, box))));
  const mark = marks.find(({ text }) => text.includes(signer))!;
  assert.ok(mark.height * 792 >= rowHeight * 0.6, JSON.stringify({ mark, fields: s.state().fields }));
});

test('a label at the right edge uses the space under it when the same row cannot fit a signature', async (t) => {
  const pdf = await PDFDocument.create();
  pdf.addPage([612, 792]).drawText('Signature of U.S. person', { x: 500, y: 470, size: 10 });
  const s = await setup(t, [], undefined, 1, await pdf.save());
  const { suggestions } = await s.registry.invoke('pdf.detect_sign_fields', { id: s.target.id }, agent) as { suggestions: PdfSigningSuggestion[] };
  const original = await s.api.layout(s.source);
  assert.equal(original.kind, 'ok');
  const label = original.value[0]!.text[0]!;
  assert.equal(suggestions.length, 1);
  assert.ok(suggestions[0]!.y > label.y + label.height);
  assert.ok(!intersects(suggestions[0]!, label));
});

test('a text run with an underscore guide leaves the adjacent printed words alone', async (t) => {
  const pdf = await PDFDocument.create();
  pdf.addPage([612, 792]).drawText('Date signed: __________________  For office only', { x: 72, y: 440, size: 11 });
  const s = await setup(t, [], undefined, 1, await pdf.save());
  const original = await s.api.layout({ ...s.source, forSigning: true });
  assert.equal(original.kind, 'ok');
  const boxes = original.value[0]!.placementText!;
  assert.equal(boxes.length, 2);
  const found = await s.registry.invoke('pdf.find_text', { id: s.target.id }, agent) as { blankId?: string }[];
  const blankId = found.find((entry) => entry.blankId)?.blankId;
  assert.ok(blankId);
  await withoutApproval(s.registry.invoke('pdf.fill_fields', { ...s.target,
    placements: [{ blankId, kind: 'date', value: '2026-12-09', signer }] }, agent), s);
  assert.equal(s.state().fields.length, 1);
  assert.ok(boxes.every((box) => !intersects(s.state().fields[0]!, box)));
  await undoFill(s);
});

test('batch refusal distinguishes stale and signed revisions and the AI can start a fresh draft', async (t) => {
  const s = await setup(t, [{ kind: 'signature' }, { kind: 'date' }]);
  const values = [{ fieldId: s.draft.fields[1]!.id, value: '2026-12-09' }];
  const batch = (revision: number) => s.registry.invoke('pdf.fill_and_sign', { ...s.target, revision, values }, agent);
  const stale = { code: 'INPUT', message: '[INPUT] The signing draft changed. Reload it and try again.' };
  await assert.rejects(batch(s.target.revision - 1), stale);
  await assert.rejects(s.registry.invoke('pdf.new_signing_draft', s.target, agent), /not signed/u);
  s.signing.adopt({ appearance: saved });
  const first = batch(s.target.revision);
  await s.review.promise;
  s.decision.resolve(true);
  await first;
  const signed = s.state();
  const copyId = signed.signedCopy!.id;
  const originalAudit = s.db.prepare('SELECT * FROM pdf_signing_audit WHERE id=?').get(copyId);
  const alreadySigned = { code: 'INPUT', message: '[INPUT] This PDF is already signed. Open the signed copy, or start a new draft to sign again.' };
  for (const revision of [s.target.revision, signed.revision]) {
    await assert.rejects(batch(revision), alreadySigned);
    await assert.rejects(s.registry.invoke('pdf.apply_saved_signature', { ...s.target, revision }, agent), alreadySigned);
    await assert.rejects(s.registry.invoke('pdf.fill_fields', { ...s.target, revision, values: [],
      placements: [{ kind: 'date', blankId: 'blank-1234567890abcdef1234' }] }, agent), alreadySigned);
  }
  await assert.rejects(s.registry.invoke('pdf.new_signing_draft', s.target, agent), stale);
  await assert.rejects(s.registry.invoke('pdf.new_signing_draft', { id: copyId, revision: signed.revision }, owner), /Open the original PDF/u);
  assert.deepEqual(s.state(), signed);

  const example = s.registry.describe('pdf.new_signing_draft')?.inputExample;
  assert.ok(example);
  assert.equal(s.registry.inputIssues('pdf.new_signing_draft', example), undefined);
  const clean = await s.registry.invoke('pdf.new_signing_draft', { ...s.target, revision: signed.revision }, agent);
  assert.deepEqual(clean, { revision: signed.revision + 1, fields: [] });
  assert.deepEqual(s.state(), { revision: signed.revision + 1, fields: [], appearances: {} });
  assert.equal(s.files.size, 2);
  assert.equal(hash(s.source.bytes), s.originalHash);
  assert.deepEqual(s.db.prepare('SELECT * FROM pdf_signing_audit WHERE id=?').get(copyId), originalAudit);
  assert.equal(s.signing.state({ id: s.target.id }).saved?.name, signer);
  assert.deepEqual(s.applied, ['pdf.fill_and_sign', 'pdf.new_signing_draft']);
  assert.deepEqual((await s.registry.undo({ ...agent, turn: 'undo-new-draft' })).undone, ['pdf.new_signing_draft']);
  assert.deepEqual(s.state(), { ...signed, revision: signed.revision + 2 });
  await s.registry.invoke('pdf.new_signing_draft', { ...s.target, revision: s.state().revision }, agent);
  const next = await s.registry.invoke('pdf.add_field', { id: s.target.id, revision: s.state().revision,
    field: { kind: 'signature', page: 1, x: 0.2, y: 0.20, width: 0.3, height: 0.06, signer, required: true } }, agent) as typeof s.draft;
  const second = await s.registry.invoke('pdf.fill_and_sign', { id: s.target.id, revision: next.revision, values: [] }, agent) as typeof s.draft;
  assert.ok(second.signedCopy?.signed);
  assert.notEqual(second.signedCopy.id, copyId);
  assert.equal(s.files.size, 3);
  assert.deepEqual(s.db.prepare('SELECT * FROM pdf_signing_audit WHERE id=?').get(copyId), originalAudit);
});

test('printed checkboxes on a flat PDF get blank IDs and are ticked inside the box', async (t) => {
  const pdf = await PDFDocument.create();
  const form = pdf.addPage([612, 792]);
  form.drawRectangle({ x: 72, y: 600, width: 10, height: 10, borderColor: rgb(0, 0, 0), borderWidth: 0.8 });
  form.drawText('Individual', { x: 90, y: 601, size: 11 });
  form.drawText('[ ] Company', { x: 72, y: 560, size: 11 });
  // A filled square is a bullet, not a checkbox.
  form.drawRectangle({ x: 72, y: 520, width: 8, height: 8, color: rgb(0, 0, 0) });
  const s = await setup(t, [], undefined, 1, await pdf.save());
  const found = await s.registry.invoke('pdf.find_text', { id: s.target.id }, agent) as
    { source: string; near?: string; blankId?: string; bounds: PdfSigningRect }[];
  const boxes = found.filter(({ source }) => source === 'checkbox');
  assert.deepEqual(boxes.map(({ near }) => near), ['Individual', '[ ] Company']);
  const [drawn] = boxes;
  const place = (kind: string, value: string | boolean) => s.registry.invoke('pdf.fill_fields', { ...s.target,
    placements: [{ blankId: drawn!.blankId, kind, value, signer }] }, agent);
  await assert.rejects(place('text', 'X'), /printed checkbox/u);
  await withoutApproval(place('checkbox', true), s);
  const [field] = s.state().fields;
  assert.ok(Math.abs(field!.x * 612 - 72) < 0.5 && Math.abs(field!.y * 792 - 182) < 0.5);
  assert.ok(Math.abs(field!.width * 612 - 10) < 0.5 && Math.abs(field!.height * 792 - 10) < 0.5);
});

const signingDay = () => formatPdfSigningDate(new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short' }).format(new Date()), undefined, 'en-US');
const dateText = (value: unknown) => (value as { text?: string } | undefined)?.text;

test('a plain fill leaves the signing date empty, and signing fills only the owner’s signing date that day', async (t) => {
  const s = await setup(t, [{ kind: 'text', label: 'Address' }, { kind: 'date' }, { kind: 'date', label: 'Date of birth', required: false },
    { kind: 'date', signer: 'Other Party', required: false }, { kind: 'signature' }]);
  s.signing.adopt({ appearance: saved });
  await withoutApproval(s.fill(['100 Example St']), s);
  assert.equal(s.state().fields[1]!.value, undefined);
  const run = s.registry.invoke('pdf.apply_saved_signature', { id: s.target.id, revision: s.state().revision }, agent);
  const { preview } = await s.review.promise;
  assert.ok(JSON.stringify(preview?.rows).includes(signingDay()), 'the approval card lists the date it will write');
  s.decision.resolve(true);
  await run;
  const [, signed, birth, other] = s.state().fields;
  assert.equal(dateText(signed!.value), signingDay());
  assert.equal(birth!.value, undefined);
  assert.equal(other!.value, undefined);
});

test('fill_and_sign fills a pending signing date itself and keeps a supplied one', async (t) => {
  for (const [values, expected] of [
    [['100 Example St'], signingDay()],
    [['100 Example St', '2026-12-09'], formatPdfSigningDate('2026-12-09', undefined, 'en-US')],
  ] as const) {
    const s = await setup(t, [{ kind: 'text', label: 'Address' }, { kind: 'date' }, { kind: 'signature' }]);
    s.signing.adopt({ appearance: saved });
    const run = s.fill([...values], 'pdf.fill_and_sign');
    const { preview } = await s.review.promise;
    assert.ok(JSON.stringify(preview?.rows).includes(expected));
    s.decision.resolve(true);
    await run;
    assert.equal(dateText(s.state().fields[1]!.value), expected);
  }
});

test('fill_and_sign dates the signing date when every mark was already placed by hand', async (t) => {
  const s = await setup(t, [{ kind: 'date' }, { kind: 'signature' }]);
  s.signing.adopt({ appearance: saved });
  const placed = await s.signing.update({ ...s.target, change: { action: 'apply', fieldId: s.draft.fields[1]!.id } });
  assert.equal(s.state().fields[0]!.value, undefined);
  const run = s.registry.invoke('pdf.fill_and_sign', { id: s.target.id, revision: placed.revision }, agent);
  const { preview } = await s.review.promise;
  assert.ok(JSON.stringify(preview?.rows).includes(signingDay()), 'the approval card lists the date it will write');
  s.decision.resolve(true);
  await run;
  assert.equal(dateText(s.state().fields[0]!.value), signingDay());
  assert.ok(s.state().signedCopy?.signed);
});

test('a large flat PDF returns at most 200 signing suggestions', async (t) => {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < 101; page++) {
    const form = pdf.addPage([612, 792]);
    form.drawText('Signature', { x: 60, y: 650, size: 12 });
    form.drawText('Date', { x: 375, y: 650, size: 12 });
  }
  const s = await setup(t, [], undefined, 101, await pdf.save());
  const { suggestions } = await s.registry.invoke('pdf.detect_sign_fields', { id: s.target.id }, agent) as { suggestions: PdfSigningSuggestion[] };
  assert.equal(suggestions.length, 200);
  assert.deepEqual([...new Set(suggestions.map(({ kind }) => kind))], ['signature', 'date']);
  assert.equal(suggestions.at(-1)?.page, 100);
});
