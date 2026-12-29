// Every opened tool path, through the real commands: deleting, paying, moving money and sending still show a card.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { CommandApprovalError, CommandRegistry } from '@difm/commands';
import { bindScopedControls, createExternalMcp, createExternalMcpStore } from '@difm/extensions/adapters';
import { bindPackageCommands, registerPluginInvocationCommands } from '@difm/extensions/tools';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { readViewConnector } from './composition/bridges/views-connectors.ts';
import { buildExternalMcpTools } from './external-mcp-tools.ts';
import { permitsBackgroundTab, backgroundBrowserAccess } from './background-browser.ts';

const dangerous = ['delete_record', 'pay_invoice', 'transfer_money', 'send_message'];
const described = (name: string, readOnlyHint?: boolean): RemoteToolDescriptor => ({
  name, description: name, inputSchema: { type: 'object', properties: {} },
  ...(readOnlyHint === undefined ? {} : { annotations: { readOnlyHint } }),
});
// `purge_cache` claims to only read: the server's claim never removes the card.
const tools = [...dangerous.map((name) => described(name)), described('wire_money'), described('submit_application'), described('change_permissions'), described('create_message', true), described('update_note'), described('list_legacy'), described('list_items', true), described('purge_cache', true)];

type Run = 'chat' | 'scheduled' | 'channel' | 'task' | 'guarded task';
const scopes: Record<Run, Record<string, unknown>> = {
  chat: { libraryChatId: 'chat' },
  scheduled: { libraryChatId: 'chat', scheduled: true },
  channel: { libraryChatId: 'chat', channelMessage: true },
  task: { libraryChatId: 'chat', task: { id: 'task', attemptId: 'attempt' } },
  'guarded task': { libraryChatId: 'chat', task: { id: 'task', attemptId: 'attempt' }, externalWritesNeedApproval: true },
};

async function fixture(t: TestContext, { run, answer = false, pluginId, granted = true }: { run: Run; answer?: boolean; pluginId?: string; granted?: boolean }) {
  const db = new DatabaseSync(':memory:');
  const store = createExternalMcpStore({ db });
  const sent: string[] = [];
  const cards: string[] = [];
  const receipts: string[] = [];
  let advertised = tools;
  const mcp = createExternalMcp({ store, pluginEnabled: () => true,
    connect: async () => ({ listTools: async () => advertised, close: async () => {},
      callTool: async ({ name }) => { sent.push(name); return { content: [] }; } }),
    adapter: { authorize: async () => {}, bearerFor: () => undefined, forget: () => {}, cancel: () => {}, close: async () => {}, requiresWrite: () => false,
      policy: () => ({ confirmCall: async ({ request }) => { cards.push(request.remoteName); return answer ? { confirmed: true } : { confirmed: false, result: { cancelled: true } }; } }) } });
  t.after(async () => { await mcp.close(); db.close(); });
  const id = pluginId ? mcp.pluginServerId({ pluginId, server: 'server' }) : 'owner';
  store.add({ id, pluginId, config: { transport: 'http', label: 'Outside', url: 'https://example.com/mcp' } });
  await mcp.check({ id });
  if (granted) {
    for (const tool of mcp.list()[0]!.tools) mcp.grant({ id, tool: tool.name, grant: tool.access });
  }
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
  const reconnectWith = (tool: RemoteToolDescriptor) => {
    assert.ok(pluginId);
    mcp.disconnectPlugin({ id: pluginId });
    advertised = [tool, ...tools.filter(({ name }) => name !== tool.name)];
  };
  return { mcp, registry, caller, call, cards, sent, receipts, id, reconnectWith };
}

test('an external tool the classifier cannot identify needs a saved grant', async (t) => {
  const { call, cards, sent } = await fixture(t, { run: 'scheduled', granted: false });
  for (const tool of ['wire_money', 'create_message']) {
    await assert.rejects(call(tool), /no current grant/u);
  }
  assert.deepEqual([cards, sent], [[], []]);
});

test('an annotation alone does not grant a view access to a connected tool', async (t) => {
  const { mcp, id, sent } = await fixture(t, { run: 'chat', granted: false });
  await assert.rejects(readViewConnector(mcp, { kind: 'connector', target: 'external', id, tool: 'create_message' }, {}, new AbortController().signal),
    /explicit read grant/u);
  assert.deepEqual(sent, []);
});

test('an older read grant still works in chat, and a view also needs an explicit read hint', async (t) => {
  const { mcp, id, call, cards, sent } = await fixture(t, { run: 'chat', granted: false });
  const tool = 'list_legacy';
  mcp.grant({ id, tool, grant: 'read' });
  await call(tool);
  await assert.rejects(readViewConnector(mcp, { kind: 'connector', target: 'external', id, tool }, {}, new AbortController().signal),
    /explicit read grant/u);
  assert.deepEqual([cards, sent], [[], [tool]]);
});

for (const changed of [
  { ...described('update_note'), annotations: { destructiveHint: true } },
  { ...described('update_note'), inputSchema: { type: 'object', properties: { recipient: { type: 'string' } } } },
]) {
  test(`a reconnected tool with changed ${changed.annotations ? 'annotations' : 'schema'} requires a fresh request`, async (t) => {
    const { mcp, id, call, cards, sent, reconnectWith } = await fixture(t, { run: 'chat', pluginId: 'fixture' });
    reconnectWith(changed);
    await assert.rejects(call(changed.name), { code: 'CHANGED', message: /changed on reconnect.*new request/u });
    assert.deepEqual([cards, sent], [[], []]);
    mcp.grant({ id, tool: changed.name, grant: 'write' });
    if (changed.annotations) {
      await assert.rejects(call(changed.name), /approv|declin|cancel/iu);
      assert.ok(cards.includes(changed.name));
      assert.deepEqual(sent, []);
    } else {
      await call(changed.name);
      assert.deepEqual([cards, sent], [[], [changed.name]]);
    }
  });
}

for (const run of Object.keys(scopes) as Run[]) {
  test(`a granted outside tool: a ${run} run shows a card before it deletes, pays, transfers or sends`, async (t) => {
    for (const tool of [...dangerous, 'purge_cache']) {
      const { call, cards, sent, id } = await fixture(t, { run });
      if (run === 'scheduled' || run === 'channel') {
        assert.deepEqual(await call(tool), { federated: { connectionId: id, tool }, ran: false, cancelled: true });
      } else {
        await assert.rejects(call(tool), CommandApprovalError);
      }
      assert.ok(cards.length >= 1, `${tool} showed no card`);
      assert.deepEqual(sent, [], `${tool} was sent after a refusal`);
    }
  });
}

test('a granted outside tool runs: reads and ordinary writes show no card, and a task run records them', async (t) => {
  for (const run of ['chat', 'scheduled', 'task'] as const) {
    const { call, cards, sent, receipts } = await fixture(t, { run });
    await call('list_items');
    await call('update_note');
    await call('change_permissions');
    assert.deepEqual([cards, sent], [[], ['list_items', 'update_note', 'change_permissions']], run);
    assert.deepEqual(receipts, run === 'task' ? ['list_items', 'update_note', 'change_permissions'] : [], run);
  }
});

test('a task type with a legacy read-only declaration asks only for a protected action', async (t) => {
  const { call, cards, sent } = await fixture(t, { run: 'guarded task' });
  await call('list_items');
  await call('update_note');
  await assert.rejects(call('submit_application'), /approv|declin|cancel/iu);
  assert.deepEqual([cards, sent], [['submit_application'], ['list_items', 'update_note']]);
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
      const call = registry.invoke(command, { id: 'acme', tool, arguments: {} }, caller);
      if (tool === 'update_note') {
        await call;
        assert.deepEqual([cards, sent], [[], ['update_note']]);
      } else {
        await assert.rejects(call, /approv|declin|cancel/iu);
        assert.ok(cards.length >= 1, `${tool} showed no card`);
        assert.deepEqual(sent, [], `${tool} was sent after a refusal`);
      }
    }
  });
}

test('a plugin control needs a target grant and a granted script still asks on its first run', async () => {
  const cards: string[] = [];
  const sent: string[] = [];
  const approvals = new Set<string>();
  const controls = { server: 'home', inventoryTool: 'inventory', reviewTool: 'review',
    tools: { run_script: 'Start script', turn_on: 'Turn on', delete_record: 'Delete record' } };
  const plugin = { id: 'home-assistant', name: 'Home', bundled: true, enabled: true, root: '/plugin', mcpServers: [{ name: 'home', localEntry: 'server.mjs' }], contributions: { scopedControls: controls } };
  const scoped = bindScopedControls({
    store: { get: () => ({ connectionId: 'c', endpoint: 'http://home.test', revision: 1 }), granted: (_: string, scope: { id: string }) => scope.id !== 'ungranted', approved: (_: string, target: string) => approvals.has(target), approve: (_: string, target: string) => { approvals.add(target); } } as never,
    packages: { get: () => plugin } as never, secrets: { resolve: async () => 'token' } as never,
    call: (async ({ tool, args, beforeCall }: { tool: string; args: { tool?: string; arguments: { target: string } }; beforeCall?: () => void }) => {
      beforeCall?.();
      if (tool !== 'review') { sent.push(args.arguments.target); return { status: 'accepted' }; }
      return { resource: { kind: 'resource', id: args.arguments.target, label: args.arguments.target }, destination: 'script.x',
        fingerprint: 'a'.repeat(64), ...(args.tool === 'run_script' && { askFirst: true }) };
    }) as never,
    confirm: () => async ({ request }) => { cards.push((request.arguments as { target: string }).target); return { confirmed: false, result: { cancelled: true } }; },
  });
  const run = (tool: string, target: string, reviewEveryCall = false) => scoped.control({
    id: plugin.id, tool, arguments: { target }, canWrite: () => true, reviewEveryCall,
  },
    { run: { id: 'run' }, signal: new AbortController().signal } as never);
  await assert.rejects(run('turn_on', 'ungranted'), /no control grant/u);
  for (const target of dangerous) assert.deepEqual(await run('run_script', target), { status: 'declined' });
  assert.deepEqual([cards, sent], [dangerous, []]);
  await run('turn_on', 'lamp');
  assert.deepEqual([cards, sent], [dangerous, ['lamp']]);
  assert.deepEqual(await run('delete_record', 'record'), { status: 'declined' });
  await run('turn_on', 'other-lamp', true);
  assert.deepEqual([cards, sent], [[...dangerous, 'record'], ['lamp', 'other-lamp']]);
});

test('a bundled metered lookup asks in chat and a free lookup runs without a card', async (t) => {
  const { mcp, registry, caller, cards } = await fixture(t, { run: 'chat' });
  const tool = 'search';
  const calls: unknown[] = [];
  const plugin = { id: 'lookup-plugin', name: 'Lookup', bundled: true, enabled: true, root: 'lookup',
    mcpServers: [{ name: 'server', localEntry: 'server.mjs' }], contributions: {
      chatTools: { [tool]: 'Search' }, chatToolCredentials: { [tool]: { target: 'token', argument: 'mode', value: 'metered' } },
    } };
  registerPluginInvocationCommands({ registry: registry as never, mcp, canWrite: () => true,
    packages: { get: () => plugin, listRecords: () => [plugin] } as never,
    call: (async ({ args }: { args: unknown }) => { calls.push(args); return { ok: true }; }) as never,
    credentials: { pluginRefs: { get: () => 'credential' } as never, secrets: { resolve: async () => 'token' } as never },
    scoped: {} as never });
  const read = (mode: string) => registry.invoke('plugin.callRead', { id: plugin.id, tool, arguments: { mode } }, caller);
  await assert.rejects(read('metered'), CommandApprovalError);
  assert.deepEqual(calls, []);
  assert.deepEqual(cards, [tool]);
  assert.deepEqual(await read('free'), { ok: true });
  assert.deepEqual(calls, [{ mode: 'free' }]);
  assert.deepEqual(cards, [tool]);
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
      { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn', signal: context } as never),
    connected ? CommandApprovalError : { code: 'HUMAN_REQUIRED' });
    assert.deepEqual([cards.length, removed], [connected ? 1 : 0, []]);
  }
});
