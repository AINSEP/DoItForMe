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
import { formatPdfSigningDate } from '@jini-ai/office/pdf';
import { createNodePdf } from '@jini-ai/office/pdf/pdfjs-node';
import { createPdfLibEdits } from '@jini-ai/office/pdf/pdf-lib';
import { createPdfLibrary, pdfMime } from '@jini-ai/office/pdf/signing';
import { PDFDocument } from 'pdf-lib';
import { createPdfSigning } from '../../adapters/pdf-signing.js';
import { limitPdfFiles, maxCountedPdfBytes, maxPdfFileBytes } from '../../core/host-pdf.js';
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
  return { put, reads, files, library: createPdfLibrary({ library: limitPdfFiles(documents) }) };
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
    pageReader: { image: async () => { throw new Error('Unused.'); },
      ocr: async ({ pages }) => ({ skipped: [], pages: pages.map((page) => ({ page,
        words: Array.from({ length: 40 }, () => ({ text: 'w'.repeat(500), left: 0, top: 0, right: 1, bottom: 1 })) })) }) } });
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
  await assert.rejects(s.registry.invoke('pdf.inspect', { fileId: hidden.id }, agent()), /Use a PDF the user shared/u);
  await s.registry.invoke('pdf.signing_state', { id: hidden.id }, agent({ approvedFileIds: [hidden.id] }));
  // A task run is given only its own files: another run's grant does not reach it.
  await assert.rejects(s.registry.invoke('pdf.signing_state', { id: hidden.id }, agent({ attachedFileIds: [] })), ToolInputError);
  await assert.rejects(s.registry.invoke('pdf.inspect', { fileId: shared.id }, owner), /requires a chat run/u);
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

test('files over 64 MB are refused and files over 16 MB are listed without reading them', async (t) => {
  const s = await setup(t);
  const large = s.put({ bytes: s.bytes, size: maxCountedPdfBytes + 1, name: 'Large.pdf' });
  const huge = s.put({ bytes: s.bytes, size: maxPdfFileBytes + 1, name: 'Huge.pdf' });
  const list = await s.registry.invoke('pdf.list', { query: 'Large' }, owner) as PdfListEntry[];
  assert.equal(list[0]!.pages, null);
  assert.deepEqual(s.reads, []);
  await assert.rejects(s.registry.invoke('pdf.readLocal', { id: huge.id }, owner),
    { code: 'INPUT', message: '[INPUT] The PDF viewer supports files up to 64 MB.' });
  assert.ok(large);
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
  await assert.rejects(adopt(901, 300), { code: 'INPUT', message: '[INPUT] The signing image exceeds the supported size.' });
  await assert.rejects(adopt(900, 301), { code: 'INPUT' });
  await adopt(900, 300);
});

test('search text given to the assistant is cut at the output limit and says so', async (t) => {
  const s = await setup(t);
  const { id } = s.put({ bytes: s.bytes, shared: true });
  const find = async (caller: CommandCaller) => await s.registry.invoke('pdf.find_text', { id, query: 'w' }, caller) as
    { text: string; source: string; reason?: string }[];
  const cut = await find(agent());
  assert.ok(cut.reduce((total, { text }) => total + text.length, 0) <= 32_000);
  assert.equal(cut.at(-1)!.source, 'lines-skipped');
  assert.match(cut.at(-1)!.reason!, /cut at 32,000 characters/u);
  assert.ok((await find(owner)).every(({ source }) => source !== 'lines-skipped'));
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
