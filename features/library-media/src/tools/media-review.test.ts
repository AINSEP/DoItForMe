import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandRegistry, type Caller } from '@difm/commands';
import { libraryRendererCommands } from './renderer.ts';

test('applying an image preview through chat requires owner approval and rechecks visibility', async () => {
  const id = crypto.randomUUID();
  const previewId = crypto.randomUUID();
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn' } as const;
  const input = { id, previewId, accept: true };
  let approves = false;
  let shared = true;
  let applied = 0;
  const registry = new CommandRegistry<Caller>({
    newId: () => crypto.randomUUID(), now: Date.now, log: () => {},
    approve: async ({ command }) => { assert.equal(command, 'library.mediaReview'); return approves; },
  });
  const ports = {
    library: { get: () => ({ id, name: 'Example.png', shared }) },
    actions: {},
    scan: {},
    access: () => ({ chatId: 'chat' }),
    mediaEdits: { inspect: async () => ({ revision: 'r', canUndo: false,
      preview: { previewId, name: 'Example.png', tags: [], operation: 'rename' } }), review: async (actualId: string, actualPreviewId: string, accept: boolean, authorize: () => void) => {
      authorize();
      assert.deepEqual({ id: actualId, previewId: actualPreviewId, accept }, input);
      applied++;
    } },
  } as unknown as Parameters<typeof libraryRendererCommands>[0];
  const command = libraryRendererCommands(ports).find(({ info }) => info.id === 'library.mediaReview')!;
  registry.register(command);
  await assert.rejects(registry.invoke(command.info.id, input, caller));
  assert.equal(applied, 0);
  approves = true;
  await registry.invoke(command.info.id, input, caller);
  assert.equal(applied, 1);
  shared = false;
  await assert.rejects(registry.invoke(command.info.id, input, caller), /Library item is unavailable/u);
  assert.equal(applied, 1);
});

test('the approval describes the waiting edit, so two images with one name read differently', async () => {
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn' } as const;
  const [renamed, cropped] = [crypto.randomUUID(), crypto.randomUUID()];
  const previews = new Map<string, { previewId: string } & Record<string, unknown>>([
    [renamed, { previewId: crypto.randomUUID(), name: 'invoice.png', tags: [], operation: 'rename' }],
    [cropped, { previewId: crypto.randomUUID(), name: 'scan.png', tags: [], operation: 'crop', width: 1, height: 1 }],
  ]);
  const cards: string[] = [];
  const registry = new CommandRegistry<Caller>({
    newId: () => crypto.randomUUID(), now: Date.now, log: () => {},
    approve: async ({ preview }) => { cards.push(JSON.stringify(preview)); return false; },
  });
  const ports = {
    library: { get: ({ id }: { id: string }) => ({ id, name: 'scan.png', size: 2048, shared: true }) },
    actions: {}, scan: {}, access: () => ({ chatId: 'chat' }),
    mediaEdits: { inspect: async (id: string) => ({ revision: 'r', width: 800, height: 600, canUndo: false, preview: previews.get(id) }) },
  } as unknown as Parameters<typeof libraryRendererCommands>[0];
  registry.register(libraryRendererCommands(ports).find(({ info }) => info.id === 'library.mediaReview')!);
  for (const [id, { previewId }] of previews) await assert.rejects(registry.invoke('library.mediaReview', { id, previewId, accept: true }, caller));
  assert.match(cards[0]!, /Rename to invoice\.png/u);
  assert.match(cards[0]!, new RegExp('LIB:' + renamed, 'u'));
  assert.match(cards[1]!, /Crop to 1 × 1 px/u);
  assert.match(cards[1]!, new RegExp('LIB:' + cropped, 'u'));
  await assert.rejects(registry.invoke('library.mediaReview', { id: cropped, previewId: crypto.randomUUID(), accept: true }, caller), /preview expired/u);
  assert.equal(cards.length, 2);
});
