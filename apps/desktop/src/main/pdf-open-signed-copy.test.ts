import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { LibraryItem, PdfLibraryEntry } from '@difm/contracts';
import type { PdfLibrary, PdfSigningService } from '@jini-ai/office/pdf/signing';
import { registerPdfCommands } from '@difm/documents/tools';
import type { Library } from '@difm/library-media';
import { visibleItem } from '@difm/library-media/tools';
import type { PdfApi } from '@jini-ai/office/pdf';
import type { CommandCaller } from './commands/service.ts';

const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

function harness(linkedChat: string) {
  const signedId = randomUUID();
  const item: LibraryItem = {
    id: signedId, kind: 'document', mime: 'application/pdf', size: bytes.length, sha256: 'signed-hash',
    name: 'Agreement-signed.pdf', tags: [], source: 'pdf-signed', created: '2026-12-15T00:00:00.000Z', shared: false,
  };
  const library = {
    get: ({ id }: { id: string }) => id === signedId ? item : undefined,
    links: ({ id }: { id: string }) => id === signedId ? [{ kind: 'chat' as const, targetId: linkedChat }] : [],
  } as unknown as Library;
  const entry: PdfLibraryEntry = { id: signedId, name: item.name, status: 'local', signed: true, size: item.size };
  const pdfs = {
    entry: ({ id }: { id: string }) => id === signedId ? entry : undefined,
    isShared: () => false,
    read: async ({ id }: { id: string }) => id === signedId ? { ...entry, bytes } : undefined,
  } as unknown as PdfLibrary;
  const routes: string[] = [];
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true,
  });
  registerPdfCommands({
    registry,
    signing: { summary: () => ({ fields: 0, pending: 0 }) } as unknown as PdfSigningService,
    library: pdfs,
    api: { inspect: async () => ({ kind: 'ok', value: { pageCount: 1 } }) } as unknown as PdfApi,
    importPdfs: async () => [], exportPdf: async () => false, loadAsset: async () => new Uint8Array(),
    readPdf: async () => ({ name: item.name, bytes }), invokeAsUser: async () => undefined,
    navigate: (page) => { routes.push(page); }, changed: () => {},
    visible: ({ reference, chatId, approved }) => visibleItem({ library, reference, chatId, approved }),
  });
  const caller = (libraryChatId: string): CommandCaller => ({ actor: 'agent', origin: 'ai-run', scope: 'test',
    turn: 'turn', chatScope: { libraryChatId, externalWritesAllowed: false } });
  return { registry, signedId, routes, caller };
}

test('pdf.open opens the signed copy saved in this chat', async () => {
  const chatId = randomUUID();
  const s = harness(chatId);
  const opened = await s.registry.invoke('pdf.open', { id: s.signedId }, s.caller(chatId)) as { opened: { id: string } };
  assert.equal(opened.opened.id, s.signedId);
  assert.deepEqual(s.routes, [`pdfs/${s.signedId}`]);
});

test('pdf.open still refuses a signed copy from another chat', async () => {
  const s = harness(randomUUID());
  await assert.rejects(s.registry.invoke('pdf.open', { id: s.signedId }, s.caller(randomUUID())), /Use a PDF the user shared/u);
  assert.deepEqual(s.routes, []);
});
