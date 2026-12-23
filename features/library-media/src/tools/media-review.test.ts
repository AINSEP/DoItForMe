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
    mediaEdits: { review: async (actualId: string, actualPreviewId: string, accept: boolean, authorize: () => void) => {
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
