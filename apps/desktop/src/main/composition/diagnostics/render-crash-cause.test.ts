import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { bindDiagnosticsCommands } from './commands.ts';
import { createDiagnostics } from './index.ts';

const causes = ['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'ScreenFileNotLoaded', 'other'];

async function setup(t: TestContext) {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-crash-cause-'));
  const diagnostics = await createDiagnostics({ userData, version: '0.0.0', isPackaged: true });
  t.after(async () => { await diagnostics.closeTraces(); rmSync(userData, { recursive: true, force: true }); });
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false, run: diagnostics.dispatch });
  bindDiagnosticsCommands({ registry, diagnostics, values: { read: () => undefined } });
  const record = (input: unknown) => registry.invoke('diagnostics.render.record', input, { actor: 'user', origin: 'renderer', scope: 'test', turn: 'test' });
  const get = (id: string) => registry.invoke('diagnostics.errors.get', { id }, { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' }) as Promise<{ cause: string }>;
  return { userData, record, get, diagnostics };
}

const crash = (n: number) => ({ id: `ERR-0000-0000-0000-000${n}`, screen: 'tasks', code: 'RENDER_CRASH' });

test('a screen crash keeps its fixed cause in the record and in the incident reads', async (t) => {
  const { userData, record, get } = await setup(t);
  for (const [index, cause] of causes.entries()) {
    await record({ ...crash(index), cause });
    strictEqual((await get(crash(index).id)).cause, cause);
  }
  // It survives a restart: the saved file is validated as a whole on the next start.
  const saved = await createDiagnostics({ userData, version: '0.0.0', isPackaged: true });
  t.after(() => saved.closeTraces());
  deepStrictEqual(saved.log.list(10).map((row) => row.cause).reverse(), causes);
});

test('a cause outside the list is refused and nothing from it is stored', async (t) => {
  const { userData, record, diagnostics } = await setup(t);
  for (const extra of [{ cause: 'private message' }, { cause: 'TimeoutError' }, { message: 'private message' }]) {
    await rejects(record({ ...crash(1), ...extra }), /DIFM_INPUT/u);
  }
  strictEqual(diagnostics.log.get(crash(1).id), undefined);
  ok(!diagnostics.log.list(10).some((row) => row.operation === 'difm.render_crash'));
  try { ok(!readFileSync(path.join(userData, 'diagnostics-errors.json'), 'utf8').includes('private')); }
  catch (error) { strictEqual((error as NodeJS.ErrnoException).code, 'ENOENT'); }
});

test('a crash record without a cause still reads well', async (t) => {
  const { record, get } = await setup(t);
  await record(crash(2));
  strictEqual((await get(crash(2).id)).cause, 'Renderer crash');
});
