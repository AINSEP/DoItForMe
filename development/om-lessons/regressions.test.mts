import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { bindAgentScan } from '../../features/chat/src/adapters/desktop-agent-inventory.ts';
import { startDesktopInventory } from '../../features/chat/src/adapters/desktop-inventory-cache.ts';
import { watchChatRun } from '../../features/chat/src/adapters/chat-run-watchdog.ts';
import { buildChatRenderTool } from '../../apps/desktop/src/main/chat-render-tool.ts';
import { createChatTransport } from '../../features/chat/src/react/chat-transport.ts';
import { registerNavigation } from '../../apps/desktop/src/main/commands/navigation.ts';

test('OM36: resolved model is published before a different engine finishes', async () => {
  const slow = Promise.withResolvers<void>();
  const snapshots: string[][] = [];
  const scan = bindAgentScan({
    resolveLaunch: ({ def }) => ({ launchPath: def.id === 'antigravity' ? undefined : '/fixture/' + def.id }) as never,
    probeModels: async ({ def }) => {
      if (def.id === 'codex') await slow.promise;
      return { models: [{ id: 'native-' + def.id, label: def.name }] } as never;
    },
  });
  const inventory = startDesktopInventory({ readLegacy: () => null, values: { set() {} },
    scan, publish: (agents) => snapshots.push(agents.flatMap(({ models }) => models.map(({ id }) => id))) });
  try {
    await setImmediate();
    assert(snapshots.some((ids) => ids.includes('native-claude') && !ids.includes('native-codex')), 'a ready model must not wait for another engine');
  } finally { slow.resolve(); await inventory.drain(); }
});

test('OM36: interrupted startup scan retries and explicit Rescan remains usable', async () => {
  const calls: boolean[] = [];
  const agent = { id: 'claude', name: 'Claude Code', available: true, models: [], reasoningOptions: [] } as never;
  const inventory = startDesktopInventory({ readLegacy: () => null, values: { set() {} }, scan: async ({ rescan }) => {
    calls.push(rescan);
    if (calls.length === 1) throw new Error('simulated interrupted scan');
    return [agent];
  } });
  assert.deepEqual(await inventory.listAgents({ rescan: false }), [agent]);
  assert.deepEqual(await inventory.listAgents({ rescan: true }), [agent]);
  assert.deepEqual(calls, [false, true, true]);
});

test('OM36: transient native probe retries once and a permanent fallback stays usable', async () => {
  for (const recovers of [true, false]) {
    const forces: boolean[] = [];
    const unavailable = { models: [{ id: 'fallback-model', label: 'Fallback' }],
      catalog: { freshness: 'offline-fallback', models: [{ id: 'fallback-model', label: 'Fallback' }], diagnostics: [{ code: 'timeout' }] } };
    const scan = bindAgentScan({
      resolveLaunch: ({ def }) => ({ launchPath: def.id === 'claude' ? '/fixture/claude' : undefined }) as never,
      probeModels: async (_, options) => {
        forces.push(options?.force ?? false);
        return (recovers && forces.length === 2 ? { models: [{ id: 'native-model', label: 'Native' }] } : unavailable) as never;
      },
    });
    const [available] = await scan({ rescan: false });
    assert.deepEqual(forces, [false, true]);
    assert.equal(available?.models[0]?.id, recovers ? 'native-model' : 'fallback-model');
  }
});

test('A2: accepted client stream timeout reattaches once without sending a prompt', async (t) => {
  // The transport reads the page address through `window`; this page is the packaged app's chat.
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { protocol: 'file:', hash: '#/chat' } } });
  t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
  const bodies: { threadId: string; runId: string; parentRunId?: string; messages: unknown[] }[] = [];
  const stream = (frames: unknown[], interrupt: boolean) => {
    const encoded = new TextEncoder();
    let index = 0;
    return new Response(new ReadableStream({
      async pull(controller) {
        if (index < frames.length) { controller.enqueue(encoded.encode('data: ' + JSON.stringify(frames[index++]) + '\n\n')); return; }
        await setImmediate();
        if (interrupt) controller.error(new DOMException('client timeout', 'TimeoutError'));
        else controller.close();
      },
    }));
  };
  const transport = createChatTransport({ threadId: 'thread', bridge: {
    readHttp: async ({ input }) => {
      bodies.push(input);
      const runId = input.parentRunId ?? input.runId;
      const start = { type: 'RUN_STARTED', threadId: 'thread', runId };
      const content = { type: 'TEXT_MESSAGE_CONTENT', messageId: 'reply', delta: 'one ' };
      const terminal = { type: 'RUN_FINISHED', threadId: 'thread', runId };
      return input.parentRunId ? stream([start, content, { ...content, delta: 'reply' }, terminal], false) : stream([start, content], true);
    },
    cancel: async () => {}, viewChanged: () => {},
  } });
  const done = Promise.withResolvers<unknown>();
  const texts: string[] = [];
  const errors: Error[] = [];
  const result = await transport.startRun({ signal: new AbortController().signal, conversationId: 'thread', agentId: 'claude',
    history: [{ id: 'user', role: 'user', content: 'prompt' }] }, {
    onEvent: (event) => { if (event.kind === 'text') texts.push(event.text); },
    onDone: done.resolve, onError: (error) => { errors.push(error); },
  });
  await done.promise;
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0]?.messages.length, 1);
  assert.deepEqual(bodies[1]?.messages, []);
  assert.equal(bodies[1]?.parentRunId, result.runId);
  assert.equal(texts.join(''), 'one reply');
  assert.deepEqual(errors, []);
});

test('OM15: tab and entity mistakes have a field and a concrete alternative', async () => {
  const definitions = new Map<string, { info: { id: string }; prepare: (input: unknown, caller: unknown) => { apply(): Promise<{ output: unknown }> } }>();
  const opens: string[] = [];
  registerNavigation({
    commands: { registry: { register: (definition: { info: { id: string } }) => definitions.set(definition.info.id, definition as never) },
      navigate: ({ page }: { page: string }) => opens.push(page) } as never,
    panels: () => [{ id: 'folders', description: '', render: { title: 'Folders' } }] as never,
    lookupEntity: () => async ({ id }) => id === 'x' ? { params: { id } } : undefined,
  });
  const navigate = async (input: unknown) => (await definitions.get('navigation.open')!.prepare(input, {}).apply()).output as Record<string, unknown>;
  const badTab = await navigate({ page: 'folders', tab: 'x' });
  assert.equal(badTab.field, 'tab');
  assert.equal(badTab.example, '{"page":"folders","tab":"viewer"}');
  const badEntity = await navigate({ page: 'folders', entity: { type: 'folder', id: 'x' } });
  assert.equal(badEntity.field, 'entity.type');
  assert.equal(badEntity.example, '{"page":"folders","entity":{"type":"file","id":"<file id>"}}');
  assert.deepEqual(opens, []);
  assert.equal((await navigate({ page: 'folders', tab: 'viewer' })).href, '/folders?tab=viewer');
  assert.equal((await navigate({ page: 'folders', entity: { type: 'file', id: 'x' } })).href, '/folders?item=x');
});

test('OM16: render_ui teaches a valid chart and pinpoints unsupported nested props', async () => {
  const events: unknown[] = [];
  const tool = buildChatRenderTool({ surfaces: () => [], allowedImage: () => false });
  assert.match(tool.descriptor.description ?? '', /"type":"chart","style":"bar"/u);
  const base = { id: 'root', component: 'difm.data-view' };
  const block = { type: 'chart', style: 'bar', rows: [{ name: 'Monday', value: 4 }] };
  const invoke = (input: unknown) => tool.handler({ run: { id: randomUUID() }, input } as never, {
    emitSurface: async (event) => { events.push(event); },
  });
  await assert.rejects(() => invoke({ components: [{ ...base, blocks: [{ type: 'chart', props: block }] }] }), /components\.0\.blocks\.0\.props/u);
  assert.deepEqual(events, []);
  assert.equal((await invoke({ components: [{ ...base, blocks: [block] }] }) as { rendered: boolean }).rendered, true);
  assert.equal(events.length, 2);
});

test('OM35: idle stream offers Stop without finishing and clears when real output returns', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const updates: string[] = [];
  const watchdog = watchChatRun({
    signal: new AbortController().signal, interactive: true, idleWarning: (waiting: boolean) => updates.push(waiting ? 'waiting' : 'active'),
    settle: ({ status }) => updates.push(status),
  } as never);
  try {
    t.mock.timers.tick(30_001);
    assert.deepEqual(updates, ['waiting']);
    watchdog.observe({ kind: 'agent', payload: { type: 'text_delta', delta: 'reply' } } as never);
    assert.deepEqual(updates, ['waiting', 'active']);
  } finally { watchdog.close(); }
});

test('OM28 (Jini): exact streamed level-four heading is semantic and HTML stays inert', async () => {
  const appRequire = createRequire(new URL('../../apps/desktop/package.json', import.meta.url));
  const { Markdown } = await import(appRequire.resolve('@jini-ai/chat/react'));
  const html = renderToStaticMarkup(createElement(Markdown, null, '#### Timing fixture heading\n\nOrdinary text. <script>globalThis.omUnexpectedScript = true</script>'));
  assert(!html.includes('<script>'));
  assert.match(html, /<h4[^>]*>Timing fixture heading<\/h4>/u);
});

test('OM29 (Jini): an explicitly linked replacement clears only its failed predecessor', async () => {
  const appRequire = createRequire(new URL('../../apps/desktop/package.json', import.meta.url));
  const reactEntry = pathToFileURL(appRequire.resolve('@jini-ai/chat/react'));
  const { retriedToolRowIds } = await import(new URL('tool-call-display.js', reactEntry).href);
  const rows = [
    { id: 'source', name: 'assistant_render_ui', status: 'error', use: { input: { id: 'original' } } },
    { id: 'unrelated', name: 'assistant_render_ui', status: 'error', use: { input: { id: 'other' } } },
    { id: 'replacement', name: 'assistant_render_ui', status: 'complete', use: { input: { id: 'corrected' }, retryOf: 'source' } },
  ];
  assert.deepEqual([...retriedToolRowIds({ rows })], ['source']);
  assert.equal(rows[0]?.status, 'error');
});
