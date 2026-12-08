// Static launch-budget gate. Assemble the actual Jini bridge manifest with in-memory
// descriptors. No CLI, MCP companion, model, browser, profile or live daemon is started.
import assert from 'node:assert/strict';
import { claudeInChromeTools } from '@difm/contracts';
import { AGENT_DEFS } from '@jini-ai/agent-runtime';
import { assembleRunToolHost } from '@jini-ai/mcp';
import { desktopStartupIds, desktopStartupToolIds } from '../../apps/desktop/src/main/chat-startup-tools.ts';
import { gapListDescriptor } from '../../apps/desktop/src/main/command-activity.ts';
import { commandToolIds } from '../../apps/desktop/src/main/commands/mcp.ts';
import { renderUiToolId } from '../../apps/desktop/src/contracts/chat-chart.ts';
import { bindDesktopTurnPolicy } from '../../apps/desktop/src/main/desktop-agent-turn-policy.ts';

const limit = 24;
// Use the projection and live channel IDs, not command aliases or legacy registrations.
const projectionIds = [...commandToolIds, renderUiToolId, gapListDescriptor.id];
const catalogOnly = ['mcp__ainsep-browser__browser_snapshot', 'tab.snapshot', 'task.update', 'doc.read', 'integration.call'];
assert.deepEqual([...projectionIds].sort(), [...desktopStartupIds].sort());
const startupToolIds = desktopStartupToolIds([...projectionIds, ...catalogOnly]);
assert.deepEqual(startupToolIds, [...desktopStartupIds]);
const turnPorts = { readPath: () => undefined, toolIds: startupToolIds };
const policy = bindDesktopTurnPolicy(turnPorts);
async function plannedTurn({ policy, id, browserChat = true }: { policy: ReturnType<typeof bindDesktopTurnPolicy>; id: string; browserChat?: boolean }) {
  const scope = policy.snapshotScope({ scope: { externalWritesAllowed: true, browserChat: browserChat ? true : undefined,
    toolProfile: 'full', libraryChatId: 'turn-one-gate' } });
  const plan = await policy.plan({ input: { agentId: id, prompt: '' }, workDir: '.', scope, signals: null } as Parameters<typeof policy.plan>[0]);
  return { scope, ...plan };
}

// The Jini bridge stays the only startup MCP manifest. Production AINSEP and
// Codex tabs are scoped to their selected run and discovered through that bridge.
async function checkBrowserOrder(id: string) {
  for (const ainsepConnected of [true, false]) {
    for (const fallbackAvailable of [true, false]) {
      const configured = bindDesktopTurnPolicy({ ...turnPorts, browserAvailability: {
        ainsepConnected: async () => ainsepConnected,
        claudeInChromeAvailable: async () => fallbackAvailable,
        codexBrowserAvailable: (chatId) => chatId === 'turn-one-gate' && fallbackAvailable,
      } });
      const { scope, runOptions } = await plannedTurn({ policy: configured, id });
      const active = [
        ...(scope?.browserControl === 'ainsep' ? ['ainsep'] : []),
        ...(runOptions.chromeIntegration === true ? ['claude-in-chrome'] : []),
        ...(scope?.browserControl === 'codex-browser' ? ['codex-browser'] : []),
      ];
      const fallback = id === 'claude' ? ['claude-in-chrome'] : id === 'codex' ? ['codex-browser'] : [];
      const expected = ainsepConnected ? ['ainsep'] : fallbackAvailable ? fallback : [];
      assert.ok(active.length <= 1, `${id} must attach at most one browser tool server`);
      assert.deepEqual(active, expected, `${id} attached a browser outside the preference order`);
      assert.equal(scope?.browserControl, expected[0] ?? 'none', `${id} browser scope differs from browser attachment`);
      if (id === 'claude') assert.equal(runOptions.disallowedTools?.includes(claudeInChromeTools), !active.includes('claude-in-chrome'));
    }
  }
}

const doNotProbe = () => { throw new Error('An isolated or non-interactive turn must not probe live browsers'); };
const isolatedPorts = { ...turnPorts, browserAvailability: {
  ainsepConnected: doNotProbe, claudeInChromeAvailable: doNotProbe, codexBrowserAvailable: doNotProbe,
} };
const fixture = bindDesktopTurnPolicy({ ...isolatedPorts, evalBrowser: { ainsep: { origin: 'http://localhost:1', root: '.' } } });
for (const id of ['claude', 'codex']) {
  const { scope, runOptions } = await plannedTurn({ policy: fixture, id });
  assert.equal(scope?.browserControl, 'none');
  assert.equal(runOptions.chromeIntegration, false);
  assert.equal(runOptions.nativeCapabilities?.web, false);
  assert.match(runOptions.systemPromptOverlay ?? '', /only the isolated ainsep-browser MCP/);
  if (id === 'claude') {
    assert.ok(runOptions.disallowedTools?.includes(claudeInChromeTools));
    assert.deepEqual(runOptions.allowedTools?.filter((name) => name.startsWith('mcp__') && !name.startsWith('mcp__jini__')),
      ['mcp__ainsep-browser__*']);
  }
}
const nonInteractive = await plannedTurn({ policy: bindDesktopTurnPolicy(isolatedPorts), id: 'claude', browserChat: false });
assert.equal(nonInteractive.scope?.browserControl, 'none');
assert.equal(nonInteractive.runOptions.chromeIntegration, false);
const nonce = '0'.repeat(48);
const bridgeToolIds = [
  'start_run', 'get_run', 'cancel_run', 'get_active_context', 'list_agents', 'search_tools', 'describe_tool',
  'search_components', 'describe_component', 'execute_delegated_tool', 'execute_readonly_delegated_tool', 'wait_for',
];

for (const id of ['claude', 'codex', 'antigravity']) {
  const def = AGENT_DEFS.find((entry) => entry.id === id);
  assert.ok(def?.externalMcpInjection, `${id} must use the Jini MCP bridge`);
  await checkBrowserOrder(id);
  const { runOptions } = await plannedTurn({ policy, id });
  assert.ok(!runOptions.allowedTools?.some((name) => name.startsWith('mcp__') && !name.startsWith('mcp__jini__')),
    `${id} must not allow another MCP server in the startup manifest`);
  const { required, options } = await assembleRunToolHost({ runId: 'turn-one-gate', resolveBaseUrl: () => 'http://127.0.0.1:1' }, {
    runManagement: true, agentList: true, activeContext: true, componentCatalog: true,
    startupToolIds, ...(def.promptViaStdin && def.promptInputFormat === 'stream-json' ? {} : { messageRelayNonce: nonce }),
    fetchImpl: async (request) => {
      const url = new URL(String(request));
      const toolId = decodeURIComponent(url.pathname.split('/').at(-1) ?? '');
      assert.ok(startupToolIds.includes(toolId), `unexpected descriptor fetch: ${toolId}`);
      return Response.json({ id: toolId, description: 'Static gate descriptor', inputSchema: { type: 'object', properties: {} } });
    },
  });
  const base = required.tools.length + Number(options.resultPaging === true);
  const concrete = options.delegatedTools?.initialTools?.length ?? 0;
  const total = base + concrete;
  const expected = def.promptViaStdin && def.promptInputFormat === 'stream-json' ? bridgeToolIds : [...bridgeToolIds, 'check_messages'];
  assert.deepEqual(required.tools.map(({ name }) => name).sort(), [...expected].sort(), `${id} bridge tool parity changed`);
  assert.equal(options.resultPaging, true, `${id} bridge lost result paging`);
  assert.equal(concrete, startupToolIds.length, `${id} startup manifest omitted configured tools`);
  assert.ok(total <= limit, `${id} turn-1 MCP schema count ${total} exceeds ${limit}`);
  console.log(`${id}: ${total}/${limit} turn-1 MCP schemas (${base} bridge, ${concrete} DIFM, 0 browser in bridge)`);
}
