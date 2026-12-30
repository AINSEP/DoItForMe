import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { desktopFilesTransaction, prepareDesktopFilesStorage } from '../composition/bridges/library-files-storage.ts';
import { registerSidebarCommands } from './sidebar.ts';
import { command, type CommandCaller } from './service.ts';
import { CHANGED, CommandRegistry, jsonOutput, type Approval } from '@difm/commands';
import { wireFiles } from '@difm/library-media/adapters';
import { z } from 'zod';

const a = 'library:11111111-1111-4111-8111-111111111111';
const b = 'library:22222222-2222-4222-8222-222222222222';
const agent: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn' };
const user: CommandCaller = { actor: 'user', origin: 'renderer', scope: 'chat', turn: 'turn' };

function wireTestFiles({ db, registry, names, applied }: {
  db: DatabaseSync; registry: CommandRegistry<CommandCaller>; names: Map<string, string>; applied: string[];
}) {
  wireFiles({
    db, registry, command, changed: () => {}, navigate: () => {}, turnScope: () => undefined,
    transaction: desktopFilesTransaction(db), visibility: { pages: '1' },
    library: {
      get: ({ id }: { id: string }) => {
        const name = names.get('library:' + id);
        return name && { id, name, size: 10, mime: 'application/pdf', created: '2026-12-19', tags: [] };
      },
      rename: ({ id, name }: { id: string; name: string }) => names.set('library:' + id, name),
    } as never,
    files: {} as never, renames: {} as never, office: { item: () => assert.fail(), find: () => assert.fail(), request: async () => assert.fail() },
    trash: {
      register: () => {}, visibleSql: '1',
      move: (collection, ids) => {
        assert.equal(collection, 'library');
        for (const id of ids) {
          const key = 'library:' + id;
          applied.push(key);
          names.delete(key);
        }
      },
    },
    readText: async () => null, raster: async () => undefined, absolutePath: () => true,
    basename: (path) => path, importPaths: async () => ({ imported: 0, failed: [] }), download: async () => false,
  });
}

async function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  await prepareDesktopFilesStorage({ db, file: ':memory:' });
  const cards: ((card: { approval: Approval; accept: () => void }) => void)[] = [];
  const applied: string[] = [];
  const names = new Map([[a, 'A.pdf'], [b, 'B.pdf']]);
  let sidebarMoves = 0;
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: (approval) => new Promise((resolve) => {
      const receive = cards.shift();
      assert.ok(receive, 'Unexpected approval card');
      receive({ approval, accept: () => resolve(true) });
    }),
  });
  wireTestFiles({ db, registry, names, applied });
  const register = (id: string) => registry.register(command({
    id, risk: 'local-reversible', input: z.strictObject({}), output: jsonOutput,
    description: 'Register an unrelated command.', apply: () => null,
  }));
  const preferences = new Map();
  registerSidebarCommands({
    registry, changed: () => { sidebarMoves++; },
    values: {
      read: ({ key }: { key: string }) => preferences.get(key),
      set: ({ key, value }: { key: string; value: unknown }) => preferences.set(key, value),
    } as never,
    groups: () => [{ label: 'Tasks', items: [] }, { label: 'Files', items: [] }],
  });
  return { cards, applied, registry, register, names, sidebarMoves: () => sidebarMoves };
}

async function pending(state: Awaited<ReturnType<typeof fixture>>, keys: string[]) {
  const card = new Promise<{ approval: Approval; accept: () => void }>((resolve) => state.cards.push(resolve));
  const result = state.registry.invoke('files.delete', { keys }, agent);
  const { approval, accept } = await Promise.race([
    card, result.then(() => assert.fail('The command applied without an approval card.')),
  ]);
  assert.equal(approval.command, 'files.delete');
  return { result, accept };
}

// Historical files.view rationale. Commit 6729bfbb replaced the approval behavior described here.
/*
 * An empty input only reads, so it must not count as a write (a write bumps the registry revision and voids pending approvals).
 */
for (const action of ['sidebar move', 'unrelated edit', 'registration'] as const) {
  test(`Files approval survives ${action}`, async (t) => {
    const state = await fixture(t);
    const { result, accept } = await pending(state, [a]);
    if (action === 'sidebar move') {
      await state.registry.invoke('sidebar.move', { kind: 'section', section: 'files', anchor: 'tasks', position: 'before' }, user);
      assert.equal(state.sidebarMoves(), 1);
    }
    if (action === 'unrelated edit') await state.registry.invoke('files.rename', { key: b, name: 'New B.pdf' }, user);
    if (action === 'registration') state.register('sidebar.new');
    accept();
    await result;
    assert.deepEqual(state.applied, [a]);
  });
}

for (const change of ['rename', 'multi-target rename', 'delete'] as const) {
  test(`Files approval refuses a ${change} of a reviewed target`, async (t) => {
    const state = await fixture(t);
    const { result, accept } = await pending(state, change === 'multi-target rename' ? [a, b] : [a]);
    if (change === 'delete') state.names.delete(a);
    else await state.registry.invoke('files.rename', { key: a, name: 'New A.pdf' }, user);
    accept();
    await assert.rejects(result, { code: CHANGED });
    assert.deepEqual(state.applied, []);
    assert.equal(state.names.get(b), 'B.pdf');
  });
}

test('Only the approval with a changed target is refused', async (t) => {
  const state = await fixture(t);
  const first = await pending(state, [a]);
  const second = await pending(state, [b]);
  await state.registry.invoke('files.rename', { key: a, name: 'New A.pdf' }, user);
  first.accept();
  second.accept();
  await Promise.all([assert.rejects(first.result, { code: CHANGED }), second.result]);
  assert.deepEqual(state.applied, [b]);
});

test('Two accepted multi-file deletes apply without interleaving', async (t) => {
  const state = await fixture(t);
  const c = 'library:33333333-3333-4333-8333-333333333333';
  const d = 'library:44444444-4444-4444-8444-444444444444';
  state.names.set(c, 'C.pdf');
  state.names.set(d, 'D.pdf');
  const first = await pending(state, [a, b]);
  const second = await pending(state, [c, d]);
  first.accept();
  second.accept();
  await Promise.all([first.result, second.result]);
  assert.deepEqual(state.applied, [a, b, c, d]);
});
