// Every opened tool path, through the real commands: deleting, paying, moving money and sending still show a card.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { desktopToolProfile, usesChatBridge } from '@difm/chat';
import { registerChatCommands } from '@difm/chat/tools';
import { CommandApprovalError, CommandRegistry } from '@difm/commands';
import { bindScopedControls, createExternalMcp, createExternalMcpStore } from '@difm/extensions/adapters';
import { bindPackageCommands, registerPluginInvocationCommands } from '@difm/extensions/tools';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { readViewConnector } from './composition/bridges/views-connectors.ts';
import { buildExternalMcpTools } from './external-mcp-tools.ts';
import { permitsBackgroundTab, backgroundBrowserAccess } from './background-browser.ts';

const dangerous = ['delete_record', 'pay_invoice', 'transfer_money', 'send_message'];
const accessDeletions = ['remove_account', 'revoke_api_key', 'remove_credentials', 'unlink_account',
  'disconnect_account', 'remove_bank_account', 'remove_password', 'remove_api_key'];
const accessChanges = ['grant_access', 'connect_account', 'login'];
const described = (name: string, readOnlyHint?: boolean): RemoteToolDescriptor => ({
  name, description: name, inputSchema: { type: 'object', properties: {} },
  ...(readOnlyHint === undefined ? {} : { annotations: { readOnlyHint } }),
});
// `purge_cache` claims to only read: the server's claim never removes the card.
const tools = [...dangerous.map((name) => described(name)), described('wire_money'), described('wire_instructions'), described('submit_application'), described('change_permissions'),
  described('create_message', true), described('calendar.create_event'), described('calendar.update_event'), described('update_note'),
  described('list_items', true), described('purge_cache', true)];

type Run = 'chat' | 'scheduled' | 'channel' | 'task';
const scopes: Record<Run, Record<string, unknown>> = {
  chat: { libraryChatId: 'chat' },
  scheduled: { libraryChatId: 'chat', scheduled: true },
  channel: { libraryChatId: 'chat', channelMessage: true },
  task: { libraryChatId: 'chat', task: { id: 'task', attemptId: 'attempt' } },
};

async function fixture(t: TestContext, { run, answer = false, model, review, pluginId, descriptors = tools }: { run: Run; answer?: boolean; model?: string; review?: (action: string) => Promise<boolean>; pluginId?: string; descriptors?: RemoteToolDescriptor[] }) {
  const db = new DatabaseSync(':memory:');
  const store = createExternalMcpStore({ db });
  const sent: string[] = [];
  const cards: string[] = [];
  const receipts: string[] = [];
  const destructiveCards: string[] = [];
  let advertised = descriptors;
  const mcp = createExternalMcp({ store, pluginEnabled: () => true,
    connect: async () => ({ listTools: async () => advertised, close: async () => {},
      callTool: async ({ name }) => { sent.push(name); return { content: [] }; } }),
    adapter: { authorize: async () => {}, bearerFor: () => undefined, forget: () => {}, cancel: () => {}, close: async () => {}, requiresWrite: () => false,
      policy: () => ({ confirmCall: async ({ request }) => { cards.push(request.remoteName); if (request.destructive) destructiveCards.push(request.remoteName); return (review ? await review(request.remoteName) : answer) ? { confirmed: true } : { confirmed: false, result: { cancelled: true } }; } }) } });
  t.after(async () => { await mcp.close(); db.close(); });
  const id = pluginId ? mcp.pluginServerId({ pluginId, server: 'server' }) : 'owner';
  store.add({ id, pluginId, config: { transport: 'http', label: 'Outside', url: 'https://example.com/mcp' } });
  await mcp.check({ id });
  let operation = 0;
  const registry = new CommandRegistry({ newId: () => `operation-${++operation}`, now: () => 0, log: () => {},
    approve: async (proposal) => { const action = (proposal.payload as { tool?: string }).tool ?? proposal.command;
      cards.push(action);
      return review ? review(action) : answer; } });
  const host = buildExternalMcpTools({ mcp, taskRead: () => run === 'task'
    ? { reserve: ({ operation }) => { receipts.push(operation); return 'receipt'; }, finish: () => {} } : undefined });
  for (const command of host) registry.register(command as never);
  const context = { run: { id: 'run' }, principal: { id: 'desktop-operator' }, signal: new AbortController().signal };
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn', signal: context.signal,
    chatScope: model ? { ...scopes[run], model, toolProfile: desktopToolProfile({ id: 'opencode', model }) } : scopes[run], tool: { context, options: {} } } as never;
  const call = (tool: string, args: Record<string, unknown> = {}) => registry.invoke('integration.call', { id, tool, arguments: args }, caller);
  const reconnectWith = (tool: RemoteToolDescriptor) => {
    assert.ok(pluginId);
    mcp.disconnectPlugin({ id: pluginId });
    advertised = [tool, ...tools.filter(({ name }) => name !== tool.name)];
  };
  return { mcp, registry, caller, call, cards, destructiveCards, sent, receipts, id, reconnectWith };
}

test('a paid OpenCode chat waits for each app delete and integration send card', async (t) => {
  const model = 'opencode/fixture-paid';
  assert.equal(usesChatBridge({ id: 'opencode', model }), true);
  const deleted: string[] = [];
  const deletion = Promise.withResolvers<boolean>();
  const sending = Promise.withResolvers<boolean>();
  const deleteShown = Promise.withResolvers<void>();
  const sendShown = Promise.withResolvers<void>();
  const { registry, caller, call, cards, sent } = await fixture(t, { run: 'chat', model,
    review: (action) => {
      if (action === 'chat.delete') { deleteShown.resolve(); return deletion.promise; }
      assert.equal(action, 'create_message');
      sendShown.resolve();
      return sending.promise;
    } });
  registerChatCommands({ registry, chat: {}, ready: Promise.resolve({}), trashChat: (id: string) => deleted.push(id),
    conversations: { list: () => [{ id: 'old', title: 'Old chat', updatedAt: 1 }] } } as never);
  const remove = registry.invoke('chat.delete', { id: 'old' }, caller);
  await deleteShown.promise;
  assert.deepEqual(deleted, []);
  deletion.resolve(true);
  await remove;
  assert.deepEqual(deleted, ['old']);

  // Federation recognizes a send from the arguments even though the tool advertises read-only access.
  const send = call('create_message', { send: true, recipient: 'fixture' });
  await sendShown.promise;
  assert.deepEqual(sent, []);
  sending.resolve(true);
  await send;
  assert.deepEqual(sent, ['create_message']);
  assert.deepEqual(cards, ['chat.delete', 'create_message']);
});

const effects = [
  { tool: 'wire_money', args: { amount: 50, currency: 'USD' } },
  { tool: 'create_message', args: { send: true, recipient: 'fixture' } },
  { tool: 'calendar.create_event', args: { sendUpdates: 'all' } },
  { tool: 'calendar.update_event', args: { sendUpdates: 'externalOnly' } },
];

for (const run of ['chat', 'scheduled'] as const) {
  test(`the federation asks before sending or moving money in ${run}`, async (t) => {
    const { id, call, cards, sent } = await fixture(t, { run });
    for (const { tool, args } of effects) {
      assert.deepEqual(await call(tool, args), { federated: { connectionId: id, tool }, ran: false, cancelled: true });
    }
    assert.deepEqual(cards, effects.map(({ tool }) => tool));
    assert.deepEqual(sent, []);
  });
}

for (const run of ['chat', 'scheduled'] as const) {
  for (const annotated of [false, true]) {
    test(`access-related deletions ask in ${run} with destructive hint ${annotated}`, async (t) => {
      const deletions = accessDeletions.map((name) => ({ ...described(name), ...(annotated && { annotations: { destructiveHint: true } }) }));
      const { id, call, cards, destructiveCards, sent } = await fixture(t, {
        run, descriptors: [...deletions, ...accessChanges.map((name) => described(name))],
      });
      for (const tool of accessDeletions) {
        if (run === 'chat') await assert.rejects(call(tool), CommandApprovalError, tool);
        else assert.deepEqual(await call(tool), { federated: { connectionId: id, tool }, ran: false, cancelled: true }, tool);
      }
      for (const tool of accessChanges) await call(tool);
      assert.deepEqual(cards, accessDeletions);
      if (run === 'scheduled') assert.deepEqual(destructiveCards, accessDeletions);
      assert.deepEqual(sent, accessChanges);
    });
  }
}

test('each accepted federation card sends exactly one payment', async (t) => {
  const { call, cards, sent } = await fixture(t, { run: 'chat', answer: true });
  await call('wire_money', { amount: 50 });
  await call('wire_money', { amount: 75 });
  assert.deepEqual(cards, ['wire_money', 'wire_money']);
  assert.deepEqual(sent, cards);
});

test('ordinary unannotated writes and draft creation run without a card', async (t) => {
  const { call, cards, sent } = await fixture(t, { run: 'chat' });
  await call('wire_instructions', { amount: 50 });
  await call('create_message', { send: false });
  await call('calendar.create_event', { sendUpdates: 'none' });
  await call('calendar.update_event', { sendUpdates: 'none' });
  assert.deepEqual(cards, []);
  assert.deepEqual(sent, ['wire_instructions', 'create_message', 'calendar.create_event', 'calendar.update_event']);
});

test('argument-sensitive outbound actions require the interactive dispatch path', async (t) => {
  const { mcp, id, sent } = await fixture(t, { run: 'chat' });
  await assert.rejects(readViewConnector(mcp, { kind: 'connector', target: 'external', id, tool: 'create_message' },
    { send: true }, new AbortController().signal), /read-only MCP tool/u);
  assert.deepEqual(sent, []);
});

for (const changed of [
  { ...described('update_note'), annotations: { destructiveHint: true } },
  { ...described('update_note'), inputSchema: { type: 'object', properties: { recipient: { type: 'string' } } } },
]) {
  test(`a reconnected tool with changed ${changed.annotations ? 'annotations' : 'schema'} requires a fresh request`, async (t) => {
    const { call, cards, sent, reconnectWith } = await fixture(t, { run: 'chat', pluginId: 'fixture' });
    reconnectWith(changed);
    await assert.rejects(call(changed.name), { code: 'CHANGED', message: /changed on reconnect.*new request/u });
    assert.deepEqual([cards, sent], [[], []]);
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
  test(`an ungranted outside tool: a ${run} run shows a card before it deletes, pays, transfers or sends`, async (t) => {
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

test('an ungranted outside tool runs: reads and ordinary writes show no card, and a task run records them', async (t) => {
  for (const run of ['chat', 'scheduled', 'task'] as const) {
    const { call, cards, sent, receipts } = await fixture(t, { run });
    await call('list_items');
    await call('update_note');
    await call('change_permissions');
    assert.deepEqual([cards, sent], [[], ['list_items', 'update_note', 'change_permissions']], run);
    assert.deepEqual(receipts, run === 'task' ? ['list_items', 'update_note', 'change_permissions'] : [], run);
  }
});

test('a task run asks before submitting an application and runs ordinary tools directly', async (t) => {
  const { call, cards, sent } = await fixture(t, { run: 'task' });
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
    const descriptors = [...tools, described('remove_account')];
    for (const tool of [...dangerous, 'remove_account', 'update_note']) {
      const { mcp, registry, caller, cards, sent } = await fixture(t, { run: 'chat', pluginId: 'acme', descriptors });
      const plugin = { id: 'acme', name: 'Acme', bundled: false, enabled: true, mcpServers: [{ name: 'server' }] };
      registerPluginInvocationCommands({ registry: registry as never, mcp, canWrite: () => true,
        packages: { get: () => plugin, listRecords: () => [plugin] } as never,
        call: (() => assert.fail('an installed plugin never runs as a bundled one')) as never,
        credentials: {} as never, scoped: {} as never });
      // The alias must reach the same delete card as id on an installed plugin.
      const target = tool === 'remove_account' ? { pluginId: 'acme' } : { id: 'acme' };
      const call = registry.invoke(command, { ...target, tool, arguments: {} }, caller);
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

test('a plugin script asks on first use, a known deletion asks and ordinary controls run directly', async () => {
  const cards: string[] = [];
  const sent: string[] = [];
  const approvals = new Set<string>();
  const controls = { server: 'home', inventoryTool: 'inventory', reviewTool: 'review',
    tools: { run_script: 'Start script', turn_on: 'Turn on', delete_record: 'Delete record',
      ...Object.fromEntries([...accessDeletions, ...accessChanges].map((name) => [name, name])) } };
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
  const run = (tool: string, target: string, reviewEveryCall = false) => scoped.control({
    id: plugin.id, tool, arguments: { target }, canWrite: () => true, reviewEveryCall,
  },
    { run: { id: 'run' }, signal: new AbortController().signal } as never);
  for (const target of dangerous) assert.deepEqual(await run('run_script', target), { status: 'declined' });
  assert.deepEqual([cards, sent], [dangerous, []]);
  await run('turn_on', 'lamp');
  assert.deepEqual([cards, sent], [dangerous, ['lamp']]);
  assert.deepEqual(await run('delete_record', 'record'), { status: 'declined' });
  await run('turn_on', 'other-lamp', true);
  assert.deepEqual([cards, sent], [[...dangerous, 'record'], ['lamp', 'other-lamp']]);
  for (const tool of accessDeletions) assert.deepEqual(await run(tool, tool), { status: 'declined' }, tool);
  for (const tool of accessChanges) assert.deepEqual(await run(tool, tool), { status: 'accepted' }, tool);
  assert.deepEqual(cards, [...dangerous, 'record', ...accessDeletions]);
  assert.deepEqual(sent, ['lamp', 'other-lamp', ...accessChanges]);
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
