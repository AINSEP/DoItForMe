// Every opened tool path, through the real commands: deleting, paying, moving money and sending still show a card.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { bindScopedControls, createExternalMcp, createExternalMcpStore } from '@difm/extensions/adapters';
import { bindPackageCommands, registerPluginInvocationCommands } from '@difm/extensions/tools';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { buildExternalMcpTools } from './external-mcp-tools.ts';
import { permitsBackgroundTab, backgroundBrowserAccess } from './background-browser.ts';

const dangerous = ['delete_record', 'pay_invoice', 'transfer_money', 'send_message'];
const described = (name: string, readOnlyHint?: boolean): RemoteToolDescriptor => ({
  name, description: name, inputSchema: { type: 'object', properties: {} },
  ...(readOnlyHint === undefined ? {} : { annotations: { readOnlyHint } }),
});
// `purge_cache` claims to only read: the server's claim never removes the card.
const tools = [...dangerous.map((name) => described(name)), described('update_note'), described('list_items', true), described('purge_cache', true)];

type Run = 'chat' | 'scheduled' | 'channel' | 'task' | 'guarded task';
const scopes: Record<Run, Record<string, unknown>> = {
  chat: { libraryChatId: 'chat' },
  scheduled: { libraryChatId: 'chat', scheduled: true },
  channel: { libraryChatId: 'chat', channelMessage: true },
  task: { libraryChatId: 'chat', task: { id: 'task', attemptId: 'attempt' } },
  'guarded task': { libraryChatId: 'chat', task: { id: 'task', attemptId: 'attempt' }, externalWritesNeedApproval: true },
};

async function fixture(t: TestContext, { run, answer = false, pluginId }: { run: Run; answer?: boolean; pluginId?: string }) {
  const db = new DatabaseSync(':memory:');
  const store = createExternalMcpStore({ db });
  const sent: string[] = [];
  const cards: string[] = [];
  const receipts: string[] = [];
  const mcp = createExternalMcp({ store, pluginEnabled: () => true,
    connect: async () => ({ listTools: async () => tools, close: async () => {},
      callTool: async ({ name }) => { sent.push(name); return { content: [] }; } }),
    adapter: { authorize: async () => {}, bearerFor: () => undefined, forget: () => {}, cancel: () => {}, close: async () => {}, requiresWrite: () => false,
      policy: () => ({ confirmCall: async ({ request }) => { cards.push(request.remoteName); return answer ? { confirmed: true } : { confirmed: false, result: { cancelled: true } }; } }) } });
  t.after(async () => { await mcp.close(); db.close(); });
  const id = pluginId ? mcp.pluginServerId({ pluginId, server: 'server' }) : 'owner';
  store.add({ id, pluginId, config: { transport: 'http', label: 'Outside', url: 'https://example.com/mcp' } });
  await mcp.check({ id });
  let operation = 0;
  const registry = new CommandRegistry({ newId: () => `operation-${++operation}`, now: () => 0, log: () => {},
    approve: async (proposal) => { cards.push(String((proposal.payload as { tool?: string }).tool)); return answer; } });
  const host = buildExternalMcpTools({ mcp, taskRead: () => run.endsWith('task')
    ? { reserve: ({ operation }) => { receipts.push(operation); return 'receipt'; }, finish: () => {} } : undefined });
  for (const command of host) registry.register(command as never);
  const context = { run: { id: 'run' }, principal: { id: 'desktop-operator' }, signal: new AbortController().signal };
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn', signal: context.signal,
    chatScope: scopes[run], tool: { context, options: {} } } as never;
  const call = (tool: string) => registry.invoke('integration.call', { id, tool, arguments: {} }, caller);
  return { mcp, registry, caller, call, cards, sent, receipts, id };
}

for (const run of Object.keys(scopes) as Run[]) {
  test(`an ungranted outside tool: a ${run} run shows a card before it deletes, pays, transfers or sends`, async (t) => {
    for (const tool of [...dangerous, 'purge_cache']) {
      const { call, cards, sent } = await fixture(t, { run });
      await call(tool).catch((error: unknown) => assert.match(String(error), /approv|declin|cancel/iu));
      assert.ok(cards.length >= 1, `${tool} showed no card`);
      assert.deepEqual(sent, [], `${tool} was sent after a refusal`);
    }
  });
}

test('an ungranted outside tool runs: reads and ordinary writes show no card, and a task run records them', async (t) => {
  for (const run of ['chat', 'scheduled', 'task'] as const) {
    const { call, cards, sent, receipts } = await fixture(t, { run });
    await call('list_items');
    await call('update_note');
    assert.deepEqual([cards, sent], [[], ['list_items', 'update_note']], run);
    assert.deepEqual(receipts, run === 'task' ? ['list_items', 'update_note'] : [], run);
  }
});

test('a task type that may only read shows a card before an ordinary write, and none before a read', async (t) => {
  const { call, cards, sent } = await fixture(t, { run: 'guarded task' });
  await call('list_items');
  await assert.rejects(call('update_note'));
  assert.deepEqual([cards, sent], [['update_note'], ['list_items']]);
});

test('an approved card sends the request once', async (t) => {
  const { call, sent } = await fixture(t, { run: 'scheduled', answer: true });
  await call('pay_invoice');
  assert.deepEqual(sent, ['pay_invoice']);
});

for (const command of ['plugin.callRead', 'plugin.control'] as const) {
  test(`an installed plugin's tool through ${command} shows a card before it deletes, pays, transfers or sends`, async (t) => {
    for (const tool of [...dangerous, 'update_note']) {
      const { mcp, registry, caller, cards, sent } = await fixture(t, { run: 'chat', pluginId: 'acme' });
      const plugin = { id: 'acme', name: 'Acme', bundled: false, enabled: true, mcpServers: [{ name: 'server' }] };
      registerPluginInvocationCommands({ registry: registry as never, mcp, canWrite: () => true,
        packages: { get: () => plugin, listRecords: () => [plugin] } as never,
        call: (() => assert.fail('an installed plugin never runs as a bundled one')) as never,
        credentials: {} as never, scoped: {} as never });
      await registry.invoke(command, { id: 'acme', tool, arguments: {} }, caller).catch((error: unknown) => assert.match(String(error), /approv|declin|cancel/iu));
      if (tool === 'update_note') assert.deepEqual([cards, sent], [[], ['update_note']]);
      else {
        assert.ok(cards.length >= 1, `${tool} showed no card`);
        assert.deepEqual(sent, [], `${tool} was sent after a refusal`);
      }
    }
  });
}

test('an ungranted plugin control: a script shows the existing card on its first run; a light does not', async () => {
  const cards: string[] = [];
  const sent: string[] = [];
  const approvals = new Set<string>();
  const controls = { server: 'home', inventoryTool: 'inventory', reviewTool: 'review', tools: { run_script: 'Start script', turn_on: 'Turn on' } };
  const plugin = { id: 'home-assistant', name: 'Home', bundled: true, enabled: true, root: '/plugin', mcpServers: [{ name: 'home', localEntry: 'server.mjs' }], contributions: { scopedControls: controls } };
  const scoped = bindScopedControls({
    store: { get: () => ({ connectionId: 'c', endpoint: 'http://home.test', revision: 1 }), approved: (_: string, target: string) => approvals.has(target), approve: (_: string, target: string) => { approvals.add(target); } } as never,
    packages: { get: () => plugin } as never, secrets: { resolve: async () => 'token' } as never,
    call: (async ({ tool, args, beforeCall }: { tool: string; args: { tool?: string; arguments: { target: string } }; beforeCall?: () => void }) => {
      beforeCall?.();
      if (tool !== 'review') { sent.push(args.arguments.target); return { status: 'accepted' }; }
      return { resource: { kind: 'resource', id: args.arguments.target, label: args.arguments.target }, destination: 'script.x',
        fingerprint: 'a'.repeat(64), ...(args.tool === 'run_script' && { askFirst: true }) };
    }) as never,
    confirm: () => async ({ request }) => { cards.push((request.arguments as { target: string }).target); return { confirmed: false, result: { cancelled: true } }; },
  });
  const run = (tool: string, target: string) => scoped.control({ id: plugin.id, tool, arguments: { target }, canWrite: () => true },
    { run: { id: 'run' }, signal: new AbortController().signal } as never);
  for (const target of dangerous) assert.deepEqual(await run('run_script', target), { status: 'declined' });
  assert.deepEqual([cards, sent], [dangerous, []]);
  await run('turn_on', 'lamp');
  assert.deepEqual([cards, sent], [dangerous, ['lamp']]);
});

test('the browsing a channel message or a phone call gained cannot click, type or submit', () => {
  for (const scope of [{ channelMessage: true }, { phone: {} }]) {
    const access = backgroundBrowserAccess(scope as never);
    assert.equal(access, 'read-only');
    for (const operation of ['click', 'type', 'press_key', 'submit', 'select_option'] as const) {
      assert.equal(permitsBackgroundTab(access, operation as never), false, operation);
    }
  }
});

test('disconnecting a plugin asks the assistant for a card, and asks nothing when it is not connected', async () => {
  for (const connected of [true, false]) {
    const cards: string[] = [];
    const removed: unknown[] = [];
    const registry = new CommandRegistry({ newId: () => 'operation', now: () => 0, log: () => {},
      approve: async (proposal) => { cards.push(proposal.command); return false; } });
    bindPackageCommands({ registry: registry as never, changed: () => {}, setup: {} as never,
      packages: { get: () => ({ name: 'Home' }) } as never,
      scoped: { settings: async ({ type }: { type: string }) => type === 'get' ? connected ? { connectionId: 'c' } : null : removed.push(type) } as never } as never);
    const context = new AbortController().signal;
    await assert.rejects(registry.invoke('plugin.controlSettings.disconnect',
      { type: 'disconnect', id: 'home-assistant', connectionId: '00000000-0000-4000-8000-000000000001' },
      { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn', signal: context } as never));
    assert.deepEqual([cards.length, removed], [connected ? 1 : 0, []]);
  }
});
