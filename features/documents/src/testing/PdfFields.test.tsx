import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { act, useState, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { PDFDocument, PDFHexString, PDFName, degrees } from 'pdf-lib';
import { CommandRegistry } from '@difm/commands';
import type { PdfFillDraftResult, PdfViewState } from '@difm/contracts';
import { createNodePdf } from '@jini-ai/office/pdf/pdfjs-node';
import type { PdfInspection, PdfResult, PdfValue } from '@jini-ai/office/pdf';
import type { PdfLibrary, PdfLibraryFile } from '../core/pdf-library.js';
import type { PdfSigningService } from '../core/pdf-signing-service.js';
import type { CommandCaller } from '../tools/command.js';
import { registerPdfAgentCommands } from '../tools/pdf/tools.js';
import { registerSigningCommands } from '../tools/pdf/signing-commands.js';
import { registerPdfViewCommands } from '../tools/pdf/view-commands.js';
import type { DocumentsUi } from '../react/ports.js';
import { PdfSigningPage } from '../react/pdf/PdfSigningPage.js';
import { PdfFields, PdfFormPage, formWidgets } from '../react/pdf/PdfFields.js';

const identity = (message: string) => message;
const ui = { useT: () => identity, useFormats: () => ({ t: identity, number: String }) } as unknown as DocumentsUi;
const internalName = 'topmostSubform[0].Page1[0].f1_01[0]';
const owner: CommandCaller = { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'form-save' };
const signal = new AbortController().signal;
const agent: CommandCaller = {
  actor: 'agent', origin: 'ai-run', scope: 'form', turn: 'form-save', signal,
  tool: { context: { principal: { id: 'desktop-operator' }, signal } } as NonNullable<CommandCaller['tool']>,
};

async function fixture() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const second = doc.addPage([500, 700]);
  second.setCropBox(40, 50, 400, 600);
  second.setRotation(degrees(90));
  const form = doc.getForm();
  const name = form.createTextField(internalName);
  name.acroField.dict.set(PDFName.of('TU'), PDFHexString.fromText('Line 1, Name'));
  name.setText('Sample Owner');
  name.addToPage(page, { x: 50, y: 700, width: 300, height: 18 });
  page.drawText('Individual/sole proprietor', { x: 74, y: 654, size: 11 });
  form.createCheckBox('topmostSubform[0].Page1[0].c1_01[0]').addToPage(page, { x: 50, y: 650, width: 13, height: 13 });
  page.drawText('Partnership', { x: 75, y: 622, size: 11 });
  page.drawText('Corporation', { x: 75, y: 596, size: 11 });
  const radio = form.createRadioGroup('entityType');
  radio.acroField.dict.set(PDFName.of('TU'), PDFHexString.fromText('Entity type'));
  radio.addOptionToPage('option1', page, { x: 50, y: 619, width: 13, height: 13 });
  radio.addOptionToPage('option2', page, { x: 50, y: 593, width: 13, height: 13 });
  const dropdown = form.createDropdown('mailingState');
  dropdown.addOptions(['CA', 'NV']);
  dropdown.select('CA');
  dropdown.addToPage(second, { x: 100, y: 210, width: 80, height: 20 });
  return new Uint8Array(await doc.save());
}

const inspectOk = (result: PdfResult<PdfInspection>) => {
  assert.equal(result.kind, 'ok');
  return result.value;
};

function renderPage(info: PdfInspection, page: number) {
  const form = { values: {}, onChange: () => {}, focused: null };
  return renderToStaticMarkup(<PdfFormPage ui={ui} form={form} entries={formWidgets(info.fields).get(page)!} group="pdf-fixture" />);
}

async function typeIntoPages(info: PdfInspection) {
  const dom = new JSDOM('<main></main>');
  const main = dom.window.document.querySelector('main')!;
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(main);
  const pages = formWidgets(info.fields);
  const edits: Record<string, PdfValue> = {};
  const Viewer = () => {
    const [values, setValues] = useState<Record<string, PdfValue>>({});
    const form = { values, focused: null, onChange: ({ name, value }: { name: string; value: PdfValue }) => {
      edits[name] = value;
      setValues((current) => ({ ...current, [name]: value }));
    } };
    return <>{[1, 2].map((page) => <PdfFormPage key={page} ui={ui} form={form} entries={pages.get(page)!} group="pdf-fixture" />)}</>;
  };
  try {
    await act(async () => root.render(<Viewer />));
    await act(async () => {
      const name = main.querySelector<HTMLInputElement>('input[aria-label="Line 1, Name"]')!;
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(name, 'Sam Rivera');
      name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      main.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
      main.querySelector<HTMLInputElement>('input[aria-label="Entity type — Corporation"]')!.click();
      const dropdown = main.querySelector<HTMLSelectElement>('select')!;
      dropdown.value = '1';
      dropdown.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    return edits;
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
}

test('AcroForm controls and the grouped field list prefer tooltips, page text and readable fallback names', async () => {
  const bytes = await fixture();
  const result = await createNodePdf().inspect({ bytes });
  const info = inspectOk(result);
  const [name, checkbox, radio, dropdown] = info.fields;
  assert.equal(name?.name, internalName);
  assert.equal(name?.label, 'Line 1, Name');
  assert.equal(checkbox?.label, 'Individual/sole proprietor');
  assert.deepEqual(radio?.optionLabels, ['Partnership', 'Corporation']);
  assert.ok(dropdown);
  assert.equal(dropdown.label, 'mailing State');
  assert.equal(dropdown.name, 'mailingState');
  assert.equal(dropdown.labelSource, 'fallback');
  const widget = dropdown.widgets?.[0];
  assert.ok(widget);
  assert.equal(widget.label, 'mailing State');
  assert.deepEqual(info.pageSizes, [{ width: 612, height: 792 }, { width: 600, height: 400 }]);
  assert.equal(widget.page, 2);
  assert.match(renderPage(info, 1), /aria-label="Line 1, Name"[^>]*value="Sample Owner"/u);
  assert.match(renderPage(info, 1), /type="checkbox"/u);
  assert.match(renderPage(info, 1), /aria-label="Entity type — Corporation"[^>]*type="radio"/u);
  assert.match(renderPage(info, 2), /<select[^>]*aria-label="mailing State"/u);
  const list = renderToStaticMarkup(<PdfFields ui={ui} form={{ values: {}, focused: { name: internalName, widget: 0 } }}
    pages={formWidgets(info.fields)} focus={() => {}} />);
  assert.match(list, /aria-pressed="true">Line 1, Name</u);
  assert.match(list, /Individual\/sole proprietor/u);
  assert.doesNotMatch(list, /topmostSubform/u);
});

test('AcroForm controls keep technical keys out of fallback labels', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  doc.getForm().createTextField(internalName).addToPage(page);
  const info = inspectOk(await createNodePdf().inspect({ bytes: await doc.save() }));
  assert.equal(info.fields[0]?.label, 'Field 1 · Page 1');
  assert.equal(info.fields[0]?.labelSource, 'fallback');
  assert.doesNotMatch(renderPage(info, 1), /aria-label="[^"]*topmostSubform/u);
});

function createDraftLibrary(source: PdfLibraryFile) {
  const files = new Map<string, PdfLibraryFile>([[source.id, source]]);
  const library = {
    entry: ({ id }: { id: string }) => files.get(id),
    read: async ({ id }: { id: string }) => files.get(id),
    add: async ({ files: newFiles, status }: Parameters<PdfLibrary['add']>[0]) => newFiles.map((file) => {
      const draft = { ...file, status, id: randomUUID() };
      files.set(draft.id, draft);
      const { bytes: _bytes, ...entry } = draft;
      return entry;
    }),
  } as PdfLibrary;
  return { files, library };
}

async function draftFixture() {
  const bytes = await fixture();
  const original = bytes.slice();
  const source = { id: randomUUID(), name: 'Fixture.pdf', bytes, status: 'local' } satisfies PdfLibraryFile;
  const { files, library } = createDraftLibrary(source);
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true });
  const api = createNodePdf();
  registerPdfAgentCommands({ registry, library, api, allowed: (id, caller) => id === source.id && caller.scope === agent.scope });
  const inspection = inspectOk(await api.inspect({ bytes }));
  return { source, files, library, registry, api, original, inspection };
}

test('viewer edits and AI fill use the same draft command and reopen with all values on their pages', async () => {
  const { source, files, library, registry, api, original, inspection } = await draftFixture();
  const form = inspectOk(await registry.invoke('pdf.inspect', { fileId: source.id }, agent) as PdfResult<PdfInspection>);
  assert.deepEqual(form.fields, JSON.parse(JSON.stringify(inspection.fields)));
  const signing = {
    inspect: async () => inspection, pageCount: async () => inspection.pageCount,
    state: () => ({ draft: { revision: 0, fields: [], appearances: {} }, saved: null }),
  } as unknown as PdfSigningService;
  const signingPorts = { registry, signing, library, requireAccess: (id: string) => assert.equal(id, source.id) };
  registerSigningCommands(signingPorts);
  registerPdfViewCommands({ ...signingPorts, changed: () => {}, show: () => {} });
  const state = await registry.invoke('pdf.signing_state', { id: source.id }, agent) as { acroFormFields: PdfInspection['fields'] };
  assert.equal(state.acroFormFields[0]?.label, form.fields[0]?.label);
  assert.deepEqual(state.acroFormFields[2]?.optionLabels, form.fields[2]?.optionLabels);
  const focus = await registry.invoke('pdf.set_view', {
    id: source.id, panel: 'fields', focusedFormField: { name: 'mailingState', widget: 0 },
  }, agent) as PdfViewState;
  assert.equal(focus.page, 2);
  assert.equal(focus.panelOpen, true);
  assert.deepEqual(focus.focusedFormField, { name: 'mailingState', widget: 0 });
  const values = await typeIntoPages(inspection);
  assert.deepEqual(values, { [internalName]: 'Sam Rivera', [form.fields[1]!.name]: true, entityType: 'option2', mailingState: 'NV' });
  await assert.rejects(registry.invoke('pdf.fill', { fileId: source.id, values }, { ...agent, scope: 'no-access' }), /shared/u);
  assert.equal(files.size, 1);
  for (const caller of [owner, agent]) {
    const fill = await registry.invoke('pdf.fill', { fileId: source.id, values }, caller) as PdfFillDraftResult;
    assert.equal(fill.kind, 'ok');
    const copy = fill.value.drafts[0]!;
    assert.equal(copy.status, 'draft');
    assert.notEqual(copy.id, source.id);
    const reopened = inspectOk(await api.inspect({ bytes: files.get(copy.id)!.bytes }));
    assert.deepEqual(reopened.fields.map(({ value }) => value), ['Sam Rivera', true, 'option2', 'NV']);
    assert.match(renderPage(reopened, 1), /aria-label="Line 1, Name"[^>]*value="Sam Rivera"/u);
    assert.match(renderPage(reopened, 1), /type="checkbox" checked=""/u);
    assert.match(renderPage(reopened, 1), /aria-label="Entity type — Corporation"[^>]*type="radio"[^>]*checked=""/u);
    assert.match(renderPage(reopened, 2), /<option value="1" selected="">NV<\/option>/u);
  }
  assert.deepEqual(files.get(source.id)?.bytes, original);
  assert.equal(files.size, 3);
});

test('inspect and split explain why an inaccessible PDF cannot be used without disclosing the file', async () => {
  const { source, registry } = await draftFixture();
  const caller = { ...agent, scope: 'no-access' };
  await assert.rejects(registry.invoke('pdf.inspect', { fileId: source.id }, caller), /INPUT.*shared/u);
  await assert.rejects(registry.invoke('pdf.split', { fileId: source.id, ranges: [{ start: 1, end: 2 }] }, caller), /INPUT.*shared/u);
  const result = await registry.invoke('pdf.split', { fileId: source.id, ranges: [{ start: 1, end: 3 }] }, agent) as PdfResult<unknown>;
  assert.equal(result.kind, 'invalid-input');
  assert.match(result.message, /page range/u);
});

test('the selected signing field exposes a named remove button and responds to both Delete and Backspace', async () => {
  const dom = new JSDOM('<main></main>');
  const main = dom.window.document.querySelector('main')!;
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(main);
  const testUi = { ...ui, pageEntity: () => ({}), IconButton: ({ label, icon: _icon, ...props }: ComponentProps<DocumentsUi['IconButton']>) =>
    <button type="button" aria-label={label} {...props} /> } as DocumentsUi;
  const id = randomUUID();
  const field = { id, kind: 'signature' as const, signer: '', required: true, page: 1, x: 0.25, y: 0.25, width: 0.2, height: 0.08 };
  const removed: string[] = [];
  try {
    await act(async () => root.render(<PdfSigningPage ui={testUi} page={1} target={{ id: randomUUID(), revision: 1 }}
      fields={[field]} appearances={{}} suggestions={[]} selected={id} active={id} busy={false} signer="" canPlace={false} dragging={false}
      add={() => {}} open={() => {}} edit={() => {}} update={async () => {}}
      remove={(field) => { removed.push(field.id); }} />));
    await act(async () => {
      main.querySelector<HTMLButtonElement>('[aria-label="Remove field"]')!.click();
      const target = main.querySelector('.difm-sign-tab-value')!;
      for (const key of ['Delete', 'Backspace', 'ArrowLeft']) {
        target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      }
    });
    assert.deepEqual(removed, [id, id, id]);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
});
