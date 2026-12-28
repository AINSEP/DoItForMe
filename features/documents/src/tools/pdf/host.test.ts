import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRefusal, CommandRegistry, type Approval } from '@difm/commands';
import type { LibraryItem, PdfListEntry } from '@difm/contracts';
import { ToolInputError } from '@jini-ai/core';
import { defaultPdfBytes, formatPdfSigningDate, maxSigningFields } from '@jini-ai/office/pdf';
import { createNodePdf } from '@jini-ai/office/pdf/pdfjs-node';
import { createPdfLibEdits } from '@jini-ai/office/pdf/pdf-lib';
import { createPdfLibrary, pdfMime } from '@jini-ai/office/pdf/signing';
import { PDFDocument } from 'pdf-lib';
import { createPdfSigning } from '../../adapters/pdf-signing.js';
import { maxCountedPdfBytes } from '../../core/host-pdf.js';
import type { DocumentLibrary } from '../../core/library-ports.js';
import type { CommandCaller, DocumentChatScope } from '../command.js';
import { registerPdfAgentCommands, registerPdfCommands } from './host.js';
import { allowChatPdf } from './access.js';

const signal = new AbortController().signal;
const owner: CommandCaller = { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'owner' };
const agent = (chatScope: Partial<DocumentChatScope> = {}): CommandCaller => ({
  actor: 'agent', origin: 'ai-run', scope: 'test', turn: randomUUID(), signal, chatScope: chatScope as DocumentChatScope,
  tool: { context: { principal: { id: 'desktop-operator' }, signal } } as NonNullable<CommandCaller['tool']>,
});

function memoryLibrary() {
  const files = new Map<string, { item: LibraryItem; bytes: Uint8Array }>();
  const reads: string[] = [];
  const put = ({ bytes, size = bytes.length, shared = false, name = 'File.pdf' }: {
    bytes: Uint8Array; size?: number; shared?: boolean; name?: string;
  }) => {
    const item: LibraryItem = { id: randomUUID(), kind: 'document', mime: pdfMime, name, size, shared, source: 'import', tags: [],
      sha256: createHash('sha256').update(bytes).update(name).digest('hex'), created: '2026-12-01T00:00:00.000Z' };
    files.set(item.id, { item, bytes });
    return item;
  };
  const documents: DocumentLibrary = {
    get: ({ id }) => files.get(id)?.item,
    list: () => ({ items: [...files.values()].map(({ item }) => item), more: false }),
    read: async ({ sha256 }) => {
      const found = [...files.values()].find(({ item }) => item.sha256 === sha256)!;
      reads.push(found.item.id);
      return found.bytes;
    },
    save: async (input) => put(input),
    saveBatch: async (inputs) => inputs.map((input) => put(input)),
    rename: async () => { throw new Error('Unused.'); },
    share: async ({ id, shared }) => { files.get(id)!.item.shared = shared; },
  };
  return { put, reads, files, library: createPdfLibrary({ library: documents }) };
}

async function setup(t: TestContext, approve: (card: Approval) => Promise<boolean> = async () => true) {
  const db = new DatabaseSync(':memory:');
  const folder = await mkdtemp(path.join(tmpdir(), 'difm-pdf-rules-'));
  t.after(async () => { db.close(); await rm(folder, { recursive: true, force: true }); });
  db.exec('CREATE TABLE library_items (id TEXT PRIMARY KEY) STRICT');
  const memory = memoryLibrary();
  const noFont = async (): Promise<never> => { throw new Error('Unused.'); };
  const api = { ...createNodePdf(), inspectStructure: createPdfLibEdits({ loadFont: noFont, loadSignatureFont: noFont }).inspectStructure };
  const signing = createPdfSigning({ db, library: memory.library, api, changed: () => {} });
  const cards: Approval[] = [];
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async (card) => { cards.push(card); return approve(card); } });
  registerPdfCommands({ registry, signing, library: memory.library, api, importPdfs: async () => [], exportPdf: async () => true,
    loadAsset: async () => new Uint8Array(), readPdf: async ({ filePath }) => ({ name: path.basename(filePath), bytes: new Uint8Array(await readFile(filePath)) }),
    invokeAsUser: (id, input) => registry.invoke(id, input, owner), changed: () => {},
    pageReader: { image: async () => { throw new Error('Unused.'); }, ocr: async () => { throw new Error('Unused.'); } } });
  registerPdfAgentCommands({ registry, api, library: memory.library, allowed: (id, caller) =>
    allowChatPdf({ id, scope: caller.chatScope, isShared: memory.library.isShared }) });
  const doc = await PDFDocument.create();
  doc.addPage();
  const bytes = new Uint8Array(await doc.save());
  const file = path.join(folder, 'Outside.pdf');
  await writeFile(file, bytes);
  return { db, api, registry, signing, cards, bytes, file, ...memory };
}

test('an assistant path import asks first; the person\'s own import has no card', async (t) => {
  const s = await setup(t);
  await s.registry.invoke('pdf.import', { path: s.file }, agent());
  assert.equal(s.cards.length, 1);
  assert.match(s.cards[0]!.preview!.detail, /Outside\.pdf/u);
  await s.registry.invoke('pdf.import', { path: s.file }, owner);
  assert.equal(s.cards.length, 1);
  assert.equal(s.files.size, 2);
});

test('an import is refused when the file changed while its card was open', async (t) => {
  let file = '';
  const s = await setup(t, async () => { await writeFile(file, 'changed'); return true; });
  file = s.file;
  await assert.rejects(s.registry.invoke('pdf.import', { path: file }, agent()), (error) => {
    assert.ok(error instanceof CommandRefusal);
    assert.equal(error.code, 'CHANGED');
    return true;
  });
  assert.equal(s.files.size, 0);
});

test('the assistant reads and changes only shared or granted PDFs', async (t) => {
  const s = await setup(t);
  const hidden = s.put({ bytes: s.bytes, name: 'Hidden.pdf' });
  const shared = s.put({ bytes: s.bytes, shared: true, name: 'Shared.pdf' });
  const listed = async (caller: CommandCaller) => (await s.registry.invoke('pdf.list', {}, caller) as PdfListEntry[]).map(({ id }) => id);
  assert.deepEqual(await listed(agent()), [shared.id]);
  const refused = { name: 'ToolInputError', message: /Use a PDF the user shared/u };
  await assert.rejects(s.registry.invoke('pdf.open', { id: hidden.id }, agent()), ToolInputError);
  await assert.rejects(s.registry.invoke('pdf.rename', { id: hidden.id, name: 'x' }, agent()), ToolInputError);
  await assert.rejects(s.registry.invoke('pdf.signing_state', { id: hidden.id }, agent()), refused);
  await assert.rejects(s.registry.invoke('pdf.inspect', { fileId: hidden.id }, agent({ libraryChatId: 'chat' })), /Use a PDF the user shared/u);
  await s.registry.invoke('pdf.signing_state', { id: hidden.id }, agent({ approvedFileIds: [hidden.id] }));
  // A task run is given only its own files: another run's grant does not reach it.
  await assert.rejects(s.registry.invoke('pdf.signing_state', { id: hidden.id }, agent({ attachedFileIds: [] })), ToolInputError);
  await assert.rejects(s.registry.invoke('pdf.inspect', { fileId: shared.id }, owner), /requires a chat run/u);
  await assert.rejects(s.registry.invoke('pdf.inspect', { fileId: shared.id }, agent()), /from a chat run/u);
});

test('export and signing edits stay for the screen only', async (t) => {
  const s = await setup(t);
  const { id } = s.put({ bytes: s.bytes, shared: true });
  for (const [command, input] of [['pdf.export', { id }], ['pdf.signingEdit', { id, revision: 0, change: { action: 'signer', signer: null } }]] as const) {
    await assert.rejects(s.registry.invoke(command, input, agent()), { code: 'HUMAN_REQUIRED' });
  }
  assert.equal(s.registry.describe('pdf.export')!.risk, 'external');
  assert.equal(s.registry.describe('pdf.export')!.humanStep?.reason, 'human-decision');
  assert.equal(s.registry.describe('pdf.signingEdit')!.humanStep?.reason, 'human-signature');
});

test('files over 64 MiB are refused before reading or saving, and files over 16 MiB are listed without reading', async (t) => {
  const s = await setup(t);
  assert.equal(defaultPdfBytes, 64 * 1024 * 1024);
  s.put({ bytes: s.bytes, size: maxCountedPdfBytes + 1, name: 'Large.pdf' });
  const huge = s.put({ bytes: s.bytes, size: defaultPdfBytes + 1, name: 'Huge.pdf' });
  const list = await s.registry.invoke('pdf.list', { query: 'Large' }, owner) as PdfListEntry[];
  assert.equal(list[0]!.pages, null);
  await assert.rejects(s.registry.invoke('pdf.readLocal', { id: huge.id }, owner),
    { code: 'INPUT', message: '[INPUT] The PDF viewer supports files up to 64 MB.' });
  assert.deepEqual(s.reads, []);

  const file = { name: 'Oversized.pdf', bytes: new Uint8Array(defaultPdfBytes + 1) };
  const refusal = { code: 'INPUT', message: /larger than the allowed file size/u };
  await assert.rejects(s.library.add({ files: [{ name: 'First.pdf', bytes: s.bytes }, file], status: 'local' }), refusal);
  await assert.rejects(s.library.addSigned({ id: randomUUID(), file, onInsert: () => assert.fail('Unexpected insert') }), refusal);
  assert.equal(s.files.size, 2);
});

test('a document can hold exactly 200 signing fields across edits but no additional fields', async (t) => {
  const s = await setup(t);
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Name: __________________  For office use', { x: 72, y: 440, size: 11 });
  const { id } = s.put({ bytes: await pdf.save(), shared: true });
  s.db.prepare('INSERT INTO library_items VALUES (?)').run(id);
  const field = { kind: 'text', page: 1, x: 0.1, y: 0.1, width: 0.2, height: 0.05, required: false, signer: 'Signer' } as const;
  const edit = (revision: number, fields: typeof field[]) =>
    s.registry.invoke('pdf.signingEdit', { id, revision, change: { action: 'add', fields } }, owner);
  await edit(0, Array<typeof field>(maxSigningFields - 1).fill(field));
  await edit(1, [field]);
  const { draft } = s.signing.state({ id });
  assert.equal(draft.fields.length, maxSigningFields);

  const refusal = { code: 'INPUT', message: /A signing draft can contain up to 200 fields/u };
  const target = { id, revision: draft.revision };
  await assert.rejects(edit(target.revision, [field]), refusal);
  await assert.rejects(s.registry.invoke('pdf.add_field', { ...target, field }, agent()), refusal);
  await assert.rejects(s.registry.invoke('pdf.add_fields', { ...target, fields: [field] }, agent()), refusal);
  const caller = agent();
  const rows = await s.registry.invoke('pdf.find_text', { id }, caller) as { blankId?: string }[];
  const blankId = rows.find((row) => row.blankId)?.blankId;
  assert.ok(blankId);
  const placement = { blankId, kind: 'text', signer: field.signer, value: 'Example' };
  await assert.rejects(s.registry.invoke('pdf.fill_fields', { ...target, placements: [placement] }, caller), refusal);
  await assert.rejects(s.registry.invoke('pdf.fill_and_sign', { ...target, placements: [placement] }, caller), refusal);
  await assert.rejects(async () => s.signing.finishBatch({ ...target, batch: { placements: [field] } }, 'agent', () => {}), refusal);
  assert.deepEqual(s.signing.state({ id }).draft, draft);
  assert.equal(s.cards.length, 0);
});

test('listing counts pages without full inspection and lets the thread run between files', async (t) => {
  const s = await setup(t);
  s.put({ bytes: s.bytes, name: 'One.pdf' });
  s.put({ bytes: s.bytes, name: 'Two.pdf' });
  const order: string[] = [];
  const structure = s.api.inspectStructure;
  s.api.inspect = async () => { throw new Error('The list must not load the text engine.'); };
  s.api.inspectStructure = async (input) => {
    order.push('count');
    if (order.length === 1) setTimeout(() => order.push('other work'), 0);
    return structure(input);
  };
  const listed = await s.registry.invoke('pdf.list', {}, owner) as PdfListEntry[];
  assert.deepEqual(listed.map(({ pages }) => pages), [1, 1]);
  assert.deepEqual(order, ['count', 'other work', 'count']);
});

test('a signature image larger than 900 by 300 is refused', async (t) => {
  const s = await setup(t);
  const png = (width: number, height: number) => {
    const bytes = Buffer.alloc(40);
    bytes.set(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
    bytes.writeUInt32BE(width, 16);
    bytes.writeUInt32BE(height, 20);
    return { kind: 'image', png: bytes.toString('base64') } as const;
  };
  const adopt = (width: number, height: number) => s.registry.invoke('pdf.signingAdopt',
    { appearance: { kind: 'draw', name: 'Sam Rivera', signature: png(width, height), initials: png(10, 10) } }, owner);
  await assert.rejects(adopt(901, 300), { code: 'INPUT', message: /no larger than 900 by 300 pixels/u });
  await assert.rejects(adopt(900, 301), { code: 'INPUT' });
  await adopt(900, 300);
});

test('Jini refusals arrive with this app\'s error type and code', async (t) => {
  const s = await setup(t);
  const { id } = s.put({ bytes: s.bytes, shared: true });
  await assert.rejects(s.registry.invoke('pdf.remove_field', { id, revision: 5, fieldId: randomUUID() }, owner), (error) => {
    assert.ok(error instanceof CommandRefusal);
    assert.equal(error.code, 'INPUT');
    assert.equal(error.message, '[INPUT] The signing draft changed. Reload it and try again.');
    return true;
  });
});

const ownerName = 'Sam Rivera';
const otherName = 'Lee Chen';

/** The owner's signature and signing date, then another signer's date boxes. */
async function datedDraft(t: TestContext) {
  const s = await setup(t);
  const { id } = s.put({ bytes: s.bytes, shared: true });
  s.db.prepare('INSERT INTO library_items VALUES (?)').run(id);
  s.signing.adopt({ appearance: { kind: 'type', font: 'Allura', name: ownerName, initials: 'SR' } });
  const boxes = [
    { kind: 'signature', signer: ownerName }, { kind: 'date', signer: ownerName, label: 'Date signed' },
    { kind: 'date', signer: otherName, label: 'Date of birth' }, { kind: 'date', signer: otherName, label: 'Start date' },
    { kind: 'date', signer: otherName, label: 'Date signed' }, { kind: 'date', signer: otherName },
  ] as const;
  const fields = boxes.map((box, i) => ({ ...box, page: 1, x: 0.1, y: 0.1 + i * 0.1, width: 0.3, height: 0.05, required: false }));
  const draft = await s.signing.update({ id, revision: 0, change: { action: 'add', fields } });
  const texts = () => s.signing.state({ id }).draft.fields.map(({ value }) => value?.kind === 'text' ? value.text : undefined);
  const fill = (index: number[], revision = draft.revision) => s.registry.invoke('pdf.fill_fields',
    { id, revision, values: index.map((i) => ({ fieldId: draft.fields[i]!.id, value: '2001-02-03' })) }, agent());
  return { ...s, id, draft, texts, fill };
}

test('a given date is taken for another signer\'s ordinary date, never for their signing date', async (t) => {
  const s = await datedDraft(t);
  for (const signingDate of [4, 5]) {
    await assert.rejects(s.fill([2, signingDate]), { code: 'INPUT', message: /signing date/u });
  }
  assert.deepEqual(s.texts(), Array<undefined>(6).fill(undefined));
  await s.fill([2, 3]);
  const given = formatPdfSigningDate('2001-02-03');
  assert.deepEqual(s.texts(), [undefined, undefined, given, given, undefined, undefined]);
});

test('signing dates only the owner\'s own signing date box', async (t) => {
  const s = await datedDraft(t);
  await s.registry.invoke('pdf.apply_saved_signature', { id: s.id, revision: s.draft.revision }, agent());
  const [, owned, ...others] = s.texts();
  assert.ok(owned);
  assert.deepEqual(others, Array<undefined>(4).fill(undefined));
});

test('the assistant is not sent to ask for the owner’s signing date', async (t) => {
  const s = await datedDraft(t);
  const fieldId = s.draft.fields[1]!.id;
  const caller = agent({ chooseInChat: async () => assert.fail('No question should be asked') });
  await assert.rejects(s.registry.invoke('pdf.ask_field_value', { id: s.id, revision: s.draft.revision, fieldId }, caller),
    { code: 'INPUT', message: /filled automatically by pdf\.fill_and_sign/u });
  assert.deepEqual(s.signing.state({ id: s.id }).draft, s.draft);
});

test('the assistant gets a long pdf.find_text result whole', async (t) => {
  const s = await setup(t);
  const pdf = await PDFDocument.create();
  for (let page = 0; page < 12; page++) {
    const sheet = pdf.addPage([612, 792]);
    for (let line = 0; line < 40; line++) sheet.drawText(`Page ${page} line ${line}: ${'words '.repeat(12)}`, { x: 20, y: 770 - line * 19, size: 8 });
  }
  const { id } = s.put({ bytes: await pdf.save(), shared: true });
  s.db.prepare('INSERT INTO library_items VALUES (?)').run(id);
  const rows = await s.registry.invoke('pdf.find_text', { id }, agent());
  assert.ok(JSON.stringify(rows).length > 32_000);
  assert.ok(JSON.stringify(rows).includes('Page 11 line 39'));
});
