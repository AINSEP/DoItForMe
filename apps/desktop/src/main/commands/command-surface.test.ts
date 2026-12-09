import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRefusal, CommandRegistry } from '@difm/commands';
import { z } from 'zod';
import { scopedDesktopCatalog } from './catalog.ts';
import { buildCommandTools, commandCatalogEntries } from './mcp.ts';
import { command, type CommandCaller } from './service.ts';
import { fieldCorrections } from './tool-errors.ts';

function harness() {
  let value = 'original';
  let approvals = 0;
  let approved = false;
  let permitted = true;
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: async (_proposal, caller) => {
      approvals++;
      assert.equal(caller.scope, 'chat');
      assert.equal(caller.turn, 'run');
      return approved;
    },
  });
  registry.register(command({
    id: 'sample.write', description: 'Update the sample value', risk: 'external', input: z.strictObject({ text: z.string() }),
    output: z.string(), example: { text: 'replacement' },
    inverse: () => {
      const original = value;
      return () => () => { value = original; };
    },
    apply: ({ text }) => {
      if (text === 'blocked by domain') throw new CommandRefusal('INPUT');
      return (value = text);
    },
  }));
  const scope = { libraryChatId: 'chat', toolProfile: 'full' as const, externalWritesAllowed: true };
  const allowCommand = () => permitted;
  const tools = buildCommandTools({ registry, scopeOf: () => scope, allowCommand });
  const catalog = () => scopedDesktopCatalog({ tools: tools.map(({ descriptor }) => descriptor),
    commands: commandCatalogEntries(registry, scope, allowCommand), keywords: {} });
  const call = (name: string, input: unknown) => {
    const tool = tools.find(({ descriptor: { id } }) => id === name);
    assert.ok(tool);
    return tool.handler({ executionId: randomUUID(), principal: { id: 'desktop-operator', roles: ['owner'] },
      run: { id: 'run' }, input, signal: new AbortController().signal });
  };
  const envelope = (input: unknown) => ({ command: 'sample.write', input });
  return { registry, catalog, call, envelope, approve: () => { approved = true; }, allow: (next: boolean) => { permitted = next; },
    value: () => value, approvals: () => approvals };
}

test('command surface keeps grants, approval and undo in the existing registry', async () => {
  const { registry, catalog, call, envelope, approve, allow, value, approvals } = harness();
  assert.match(catalog().search({ query: 'update sample' })[0]?.signature ?? '', /text/u);
  const descriptor = catalog().describe({ id: 'sample.write' });
  assert.deepEqual(descriptor?.inputSchema, registry.describe('sample.write')?.inputSchema);
  assert.equal(descriptor && 'call' in descriptor ? descriptor.call : undefined, 'Use run_command with {"command":"sample.write","input":{...}}.');
  const invalid = await call('run_command', envelope({ wrong: 1 })) as { status: string; corrections: string[]; inputSchema: unknown; example: unknown };
  assert.equal(invalid.status, 'invalid');
  assert.match(invalid.corrections.join(' '), /wrong/u);
  assert.deepEqual(invalid.inputSchema, registry.describe('sample.write')?.inputSchema);
  assert.deepEqual(invalid.example, envelope({ text: 'replacement' }));
  assert.equal(approvals(), 0);
  assert.equal((await call('run_command', envelope({ text: 'replacement' })) as { status: string }).status, 'declined');
  assert.equal(value(), 'original');
  assert.equal(approvals(), 1);
  approve();
  assert.equal(await call('run_command', envelope({ text: 'replacement' })), 'replacement');
  assert.equal(approvals(), 2);
  await assert.rejects(async () => call('run_command', envelope({ text: 'blocked by domain' })), /INPUT/u);
  allow(false);
  assert.equal(catalog().describe({ id: 'sample.write' }), null);
  await assert.rejects(async () => call('run_command', envelope({ text: 'blocked' })), /not available/u);
  allow(true);
  assert.deepEqual(await call('undo', {}), { turn: 'run', undone: ['sample.write'], skipped: [] });
  assert.equal(value(), 'original');
});

test('validation corrections preserve paths inside input alternatives', () => {
  const schema = z.object({ target: z.union([z.strictObject({ id: z.string() }), z.strictObject({ key: z.string() })]) });
  const parsed = schema.safeParse({ target: { wrongField: 1 } });
  assert.ok(!parsed.success);
  assert.match(fieldCorrections(parsed.error).join(' '), /target\.wrongField/u);
});

test('the shared SQLite catalog keeps keyword-only matches private and isolates snapshots', () => {
  const { catalog } = harness();
  const scoped = catalog();
  const toolsOnly = scopedDesktopCatalog({
    tools: [{ id: 'other.read', description: 'Read the other value.',
      inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] } }],
    commands: [],
    keywords: { 'other.read': 'zebrabridge' },
  });
  assert.equal(scoped.search({ query: 'update sample' })[0]?.id, 'sample.write');
  const [hit] = toolsOnly.search({ query: 'zebrabridge' });
  assert.equal(hit?.id, 'other.read');
  assert.equal(hit.signature, 'key: string');
  assert.equal(hit.description, 'Read the other value.');
  assert.equal(toolsOnly.describe({ id: 'other.read' })?.description, hit.description);
  assert.deepEqual(scoped.search({ query: 'zebrabridge' }), []);
  assert.equal(toolsOnly.describe({ id: 'sample.write' }), null);
  assert.equal(toolsOnly.search({ query: 'zebrabridge' })[0]?.id, 'other.read');
});
