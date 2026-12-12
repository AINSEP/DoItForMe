import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createDesktopAutoPlugins } from '@difm/extensions/adapters';
import { chatAgentPluginTurn } from '@difm/chat/adapters';

test('first-use exclusion survives reload and stays in its conversation', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const plugin = { family: 'agent', id: 'forecast', name: 'Forecast', version: '1', enabled: true,
    root: '', mcpServers: [], skills: [{ name: 'forecast', file: 'SKILL.md' }] };
  const packages = {
    listRecords: () => [plugin], find: () => plugin, effectiveFile: async () => 'fixture guidance',
    rankAgentPlugins: ({ query, candidates }) => query === 'hi' ? [] : candidates.map((entry) => ({ ...entry, score: 12 })),
  };
  const errors = [];
  const open = () => createDesktopAutoPlugins({ db, packages, readMode: () => 'auto', report: ({ error }) => errors.push(error) });
  let auto = open();
  const run = async (conversationId, query, expected, excluded) => {
    const signal = new AbortController().signal;
    const projected = [];
    const turn = chatAgentPluginTurn({ turn: { project: (event) => projected.push(event) }, signal });
    const text = await auto.guidanceForTurn({ conversationId, query, signal, turn });
    auto.forget(turn);
    assert.deepEqual(errors, []);
    assert.deepEqual(Array.from(text.matchAll(/pluginId="([^"]+)"/g), ([, id]) => id), expected);
    assert.equal(text.includes('fixture guidance'), expected.length > 0);
    const events = JSON.parse(JSON.stringify(turn.usageEvents()));
    assert.deepEqual(events, projected);
    assert.equal(events.length, 1);
    assert.equal(events[0].data.conversationId, conversationId);
    assert.deepEqual(events[0].data.state.excluded, excluded);
    assert.deepEqual(events[0].data.plugins.map(({ id }) => id), expected);
  };
  auto.exclude({ conversationId: 'first', excluded: ['forecast'] });
  auto = open();
  await run('first', 'forecast', [], ['forecast']);
  await run('second', 'forecast', ['forecast'], []);
  await run('second', 'hi', [], []);
  await run('first', 'forecast', [], ['forecast']);
  auto.exclude({ conversationId: 'first', excluded: [] });
  await run('first', 'forecast', ['forecast'], []);
});

test('renderer history uses current exclusions and can replace a stale strip cache', async (t) => {
  const { registerChatCommands } = await import('@difm/chat/tools');
  const { restorePluginExclusions } = await import('@difm/chat/testing');
  const rows = new Map();
  globalThis.window = Object.assign(new EventTarget(), {
    localStorage: { getItem: (key) => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, value) },
  });
  t.after(() => { delete globalThis.window; });
  const conversationId = 'chat';
  const data = { conversationId, state: { excluded: [] }, plugins: [{ id: 'forecast', name: 'Forecast' }] };
  const messages = [{ events: [{ kind: 'ext', name: 'agent_plugins', data }] }];
  const commands = new Map();
  let excluded = [];
  const autoPlugins = { exclusions: () => excluded, exclude: (input) => { excluded = input.excluded; } };
  registerChatCommands({ ready: Promise.resolve({ autoPlugins }), chat: { load: async () => messages },
    registry: { register: (cmd) => commands.set(cmd.info.id, cmd) } });
  const invoke = async (id, input) => (await commands.get(id).prepare({ conversationId, ...input }, { actor: 'user' }).apply()).output;
  for (const ids of [['forecast'], []]) {
    await invoke('chat.excludeAgentPlugins', { excluded: ids });
    const [message] = await invoke('chat.history');
    const usage = message.events[0].data;
    assert.deepEqual(usage.state.excluded, ids);
    restorePluginExclusions(usage, window.localStorage.setItem);
    const local = JSON.parse([...rows.values()][0]);
    assert.deepEqual(local.excluded, ids);
    assert.deepEqual(data.state.excluded, []);
  }
});
