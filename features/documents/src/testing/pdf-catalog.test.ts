import assert from 'node:assert/strict';
import test from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { registerPdfCommands, type PdfCommandPorts } from '../tools/pdf/host.ts';
import type { CommandCaller } from '../tools/command.ts';
import type { PdfListEntry } from '@difm/contracts';

test('listing counts pages without full inspection and lets the thread run between files', async () => {
  const order: string[] = [];
  const entries = ['one', 'two'].map((id) => ({ id, name: `${id}.pdf`, status: 'local' as const, size: 1 }));
  const library = { list: () => entries, read: async ({ id }: { id: string }) => ({ bytes: new TextEncoder().encode(id) }) };
  const api = { inspectStructure: async ({ bytes }: { bytes: Uint8Array }) => {
    order.push(new TextDecoder().decode(bytes));
    if (order.length === 1) setTimeout(() => order.push('other work'), 0);
    return { kind: 'ok', value: { pageCount: 3 } };
  } };
  const registry = new CommandRegistry<CommandCaller>({ newId: () => crypto.randomUUID(), now: Date.now, log: () => {}, approve: async () => false });
  const signing = { summary: () => ({ fields: 0, pending: 0 }) };
  registerPdfCommands({ registry, library, api, signing } as unknown as PdfCommandPorts);
  const listed = await registry.invoke('pdf.list', {}, { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'list' }) as PdfListEntry[];
  assert.deepEqual(listed.map(({ pages }) => pages), [3, 3]);
  assert.deepEqual(order, ['one', 'other work', 'two']);
});
