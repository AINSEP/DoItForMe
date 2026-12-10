import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry, type Approval } from '@difm/commands';
import type { LibraryItem, PdfViewState } from '@difm/contracts';
import type { PdfApi, PdfSignatureAppearance, PdfSigningFieldInput } from '@difm/pdf';
import { createNodePdf } from '@difm/pdf/node';
import { PDFDocument } from 'pdf-lib';
import { createPdfSigning } from '../../adapters/pdf/signing.js';
import type { PdfLibrary, PdfLibraryFile } from '../../core/pdf-library.js';
import type { CommandCaller } from '../command.js';
import { registerPdfCommands } from './viewer-tools.js';
import { createViews } from './view-commands.js';
import { fieldGeometry } from '../../react/pdf/field-geometry.js';

const signer = 'Sam Rivera';
const saved = { kind: 'type', font: 'Allura', name: signer, initials: 'SR' } satisfies PdfSignatureAppearance;
const agent: CommandCaller = { scope: 'test', turn: 'autofill', actor: 'agent', origin: 'ai-run', chatScope: {} };
const owner: CommandCaller = { scope: 'desktop', turn: 'owner', actor: 'user', origin: 'renderer' };
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
type Field = Pick<PdfSigningFieldInput, 'kind'> & Partial<PdfSigningFieldInput>;

async function setup(t: TestContext, fieldList: Field[], wrapSignCopy?: (signCopy: PdfApi['signCopy']) => PdfApi['signCopy'], pages = 1) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const id = randomUUID();
  db.exec('CREATE TABLE library_items (id TEXT PRIMARY KEY) STRICT');
  db.prepare('INSERT INTO library_items VALUES (?)').run(id);
  const doc = await PDFDocument.create();
  doc.addPage().drawText('Autofill agreement');
  for (let i = 1; i < pages; i++) doc.addPage();
  const original = await doc.save();
  const source = { id, name: 'Agreement.pdf', status: 'local', bytes: original } satisfies PdfLibraryFile;
  const files = new Map<string, PdfLibraryFile>([[id, source]]);
  const library = {
    entry: ({ id }: { id: string }) => files.get(id), read: async ({ id }: { id: string }) => files.get(id),
    isShared: (input: { id: string }) => input.id === id,
    addSigned: async ({ id, file, onInsert }: Parameters<PdfLibrary['addSigned']>[0]) => {
      const copy = { id, ...file, status: 'local', signed: true } as const;
      onInsert({ id, name: file.name, sha256: hash(file.bytes) } as LibraryItem);
      files.set(id, copy);
      return copy;
    },
  } as PdfLibrary;
  const api = createNodePdf();
  if (wrapSignCopy) api.signCopy = wrapSignCopy(api.signCopy);
  const signing = createPdfSigning({ db, library, api, changed: () => {} });
  const draft = await signing.update({ id, revision: 0, change: { action: 'add', fields: fieldList.map((field, i) => ({
    page: 1, x: 0.2, y: 0.2 + i * 0.10, width: 0.5, height: 0.06, required: true, signer, ...field,
  })) } });
  const review = Promise.withResolvers<Approval>();
  const decision = Promise.withResolvers<boolean>();
  const applied: string[] = [];
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: (entry) => {
    if (entry.state === 'applied') applied.push(entry.command);
  }, approve: async (approval) => {
    review.resolve(approval);
    return decision.promise;
  } });
  const shown: string[] = [];
  const view = Promise.withResolvers<void>();
  registerPdfCommands({ registry, signing, library, api,
    importPdfs: async () => [], exportPdf: async () => false, loadAsset: async () => new Uint8Array(),
    readPdf: async () => source, invokeAsUser: (key, input) => registry.invoke(key, input, owner),
    navigate: (page) => { shown.push(page); }, changed: () => view.resolve() });
  const state = () => signing.state({ id }).draft;
  const target = { id, revision: draft.revision };
  const fill = (values: (string | boolean)[], name = 'pdf.fill_fields') => registry.invoke(name, { ...target,
    values: values.map((value, i) => ({ fieldId: draft.fields[i]!.id, value })) }, agent);
  return { api, db, source, files, originalHash: hash(original), registry, signing, state, draft, target, fill, review, decision, shown, view, applied };
}

test('fill_fields reviews normalized values once, writes nothing before approval, and undoes the whole draft revision', async (t) => {
  const s = await setup(t, [{ kind: 'text', label: 'Address' }, { kind: 'date', dateFormat: 'DD/MM/YYYY' }, { kind: 'name' },
    { kind: 'email' }, { kind: 'checkbox', required: false }]);
  const run = s.fill(['100 Example St', '2024-02-29', signer, 'sam@example.com', false]);
  const { preview } = await s.review.promise;
  assert.deepEqual(preview?.rows?.map(({ value }) => value), ['100 Example St', '29/02/2024', signer, 'sam@example.com', 'Unchecked']);
  assert.match(preview?.rows?.[0]?.label ?? '', /Address.*Page 1/u);
  assert.deepEqual(s.state(), s.draft);
  s.decision.resolve(true);
  await run;
  assert.equal(s.state().revision, s.draft.revision + 1);
  assert.deepEqual(s.state().fields.map(({ value }) => value?.kind === 'text' ? value.text : value?.kind === 'checkbox' && value.checked),
    ['100 Example St', '29/02/2024', signer, 'sam@example.com', false]);
  assert.deepEqual((await s.registry.undo({ ...agent, turn: 'undo' })).undone, ['pdf.fill_fields']);
  assert.deepEqual(s.state().fields, s.draft.fields);
});

test('fill_fields decline makes no change', async (t) => {
  const s = await setup(t, [{ kind: 'text' }]);
  const rejected = assert.rejects(s.fill(['100 Example St']), /declined/u);
  await s.review.promise;
  s.decision.resolve(false);
  await rejected;
  assert.deepEqual(s.state(), s.draft);
});

test('fill_fields rejects invalid dates before showing approval or changing any fields', async (t) => {
  const s = await setup(t, [{ kind: 'text' }, { kind: 'date' }]);
  let reviewed = false;
  void s.review.promise.then(() => { reviewed = true; });
  for (const date of ['2025-02-29', '2026-04-31', '2026-13-01', 'today']) {
    await assert.rejects(s.fill(['100 Example St', date]), /valid calendar date/u);
  }
  assert.equal(reviewed, false);
  assert.deepEqual(s.state(), s.draft);
});

test('fill_fields rejects a revision conflict while waiting and refuses a completed field', async (t) => {
  const s = await setup(t, [{ kind: 'text' }, { kind: 'text' }]);
  const failed = assert.rejects(s.fill(['100 Example St']), /draft changed/u);
  await s.review.promise;
  const first = s.draft.fields[0]!;
  const changed = await s.signing.update({ ...s.target, change: { action: 'apply', fieldId: first.id, text: 'Existing value' } });
  s.decision.resolve(true);
  await failed;
  await assert.rejects(s.registry.invoke('pdf.fill_fields', { ...s.target, revision: changed.revision,
    values: [{ fieldId: s.draft.fields[1]!.id, value: 'Another value' }, { fieldId: first.id, value: 'Overwrite' }] }, agent), /already completed/u);
  assert.deepEqual(s.state(), changed);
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
    await assert.rejects(Promise.race([run, s.review.promise]), { code: 'HUMAN_REQUIRED' });
  }
  assert.deepEqual(s.state(), s.draft);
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

test('fill_and_sign approves one plan, saves a real signed copy, and leaves original bytes intact', async (t) => {
  const s = await setup(t, [{ kind: 'text', label: 'Address' }, { kind: 'date' }, { kind: 'signature' }, { kind: 'initials' }]);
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
  assert.ok(fields.every(({ value }) => value));
  assert.equal(hash(s.source.bytes), s.originalHash);
  const bytes = s.files.get(signedCopy.id)!.bytes;
  assert.notEqual(hash(bytes), s.originalHash);
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
  const text = await s.api.extractText({ bytes });
  assert.equal(text.kind, 'ok');
  assert.match(text.value[0]!.text, /100 Example St/u);
  assert.match(text.value[0]!.text, /2026-12-09/u);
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
