// Static launch-budget gate. Assemble the actual Jini bridge manifest with in-memory
// descriptors. No CLI, MCP companion, model, browser, profile or live daemon is started.
import assert from 'node:assert/strict';
import { askChoiceToolId, claudeInChromeTools, usesDifmTabTools } from '@difm/contracts';
import { AGENT_DEFS } from '@jini-ai/agent-runtime';
import { assembleRunToolHost, createCommandSurface, META_TOOLS } from '@jini-ai/mcp';
import { desktopStartupIds, desktopStartupToolIds } from '../../apps/desktop/src/main/chat-startup-tools.ts';
import { gapListDescriptor } from '../../apps/desktop/src/main/composition/bridges/admin-activity.ts';
import { commandToolIds } from '../../apps/desktop/src/main/commands/mcp.ts';
import { renderUiToolId } from '../../apps/desktop/src/contracts/chat-chart.ts';
import { bindDesktopTurnPolicy } from '../../apps/desktop/src/main/desktop-agent-turn-policy.ts';
import { collectTurnGuidance } from '../../apps/desktop/src/main/composition/turn-guidance.ts';

import { describeBrowserControl, exposesTabTool } from '../../apps/desktop/src/main/desktop-browser-policy.ts';

const limit = 24;
// Use the projection and live channel IDs, not command aliases or legacy registrations.
const projectionIds = [renderUiToolId, askChoiceToolId, gapListDescriptor.id];
const surface = createCommandSurface({ commands: [], dispatch: assert.fail });
assert.deepEqual(surface.tools.map(({ name }) => name).sort(), [...commandToolIds].sort());
const catalogOnly = ['mcp__ainsep-browser__browser_snapshot', 'tab.snapshot', 'browser.control_status', 'task.update', 'doc.read', 'integration.call'];
assert.deepEqual([...projectionIds].sort(), [...desktopStartupIds].sort());
const startupToolIds = desktopStartupToolIds([...projectionIds, ...catalogOnly]);
assert.deepEqual(startupToolIds, [...desktopStartupIds]);
const turnPorts = { readPath: () => undefined, toolIds: [...startupToolIds, ...commandToolIds], routing: collectTurnGuidance(),
  taskTurnPlan: () => assert.fail('A startup browser check should plan a chat turn.') };
const policy = bindDesktopTurnPolicy(turnPorts);
async function plannedTurn({ policy, id, browserChat = true, prompt = '' }: { policy: ReturnType<typeof bindDesktopTurnPolicy>; id: string; browserChat?: boolean; prompt?: string }) {
  const scope = policy.snapshotScope({ scope: { externalWritesAllowed: true, browserChat: browserChat ? true : undefined,
    toolProfile: 'full', libraryChatId: 'turn-one-gate' } });
  const plan = await policy.plan({ input: { agentId: id, prompt }, workDir: '.', scope, signals: null } as Parameters<typeof policy.plan>[0]);
  return { scope, ...plan };
}

// The bridge stays the only startup MCP manifest. The browser catalog is
// scoped to the selected provider and native Claude is enabled only on its path.
async function checkBrowserOrder(id: string) {
  for (const [ainsep, claude, codex, playwright] of Array.from({ length: 16 }, (_, bits) =>
    [1, 2, 4, 8].map((bit) => Boolean(bits & bit)))) {
    let playwrightProbes = 0;
    const configured = bindDesktopTurnPolicy({ ...turnPorts, browserAvailability: {
      ainsepConnected: async () => ainsep,
      claudeInChromeAvailable: async () => claude,
      codexBrowserAvailable: (chatId) => chatId === 'turn-one-gate' && codex,
      playwrightAvailable: () => { playwrightProbes++; return playwright; },
    } });
    const { scope, runOptions } = await plannedTurn({ policy: configured, id, prompt: 'Open the video at https://example.com/demo and tell me what appears on screen.' });
    const expected = ainsep ? 'ainsep' : id === 'claude' && claude ? 'claude-in-chrome'
      : id === 'codex' && codex ? 'codex-browser' : playwright ? 'playwright' : 'none';
    const active = [
      ...(scope?.browserControl === 'ainsep' ? ['ainsep'] : []),
      ...(runOptions.chromeIntegration === true ? ['claude-in-chrome'] : []),
      ...(exposesTabTool(scope, 'tab.snapshot', () => codex) ? [scope?.browserControl] : []),
    ];
    assert.deepEqual(active, expected === 'none' ? [] : [expected], `${id} must attach only the highest-priority available browser`);
    assert.equal(scope?.browserControl, expected, `${id} browser scope differs from browser attachment`);
    assert.equal(usesDifmTabTools(scope?.browserControl), active.some((path) => path === 'codex-browser' || path === 'playwright'));
    assert.equal(describeBrowserControl(expected).status, expected === 'none' ? 'unavailable' : 'selected');
    assert.equal(playwrightProbes, Number(expected === 'playwright' || expected === 'none'));
    assert.match(runOptions.systemPromptOverlay ?? '', /\(1\).*AINSEP.*\(2\).*Claude in Chrome.*\(3\).*on Codex.*\(4\).*Playwright/u);
    assert.match(runOptions.systemPromptOverlay ?? '', /browser\.control_status.*open the source in the connected browser.*inspect the page or video frames/u);
    if (expected === 'playwright') assert.match(runOptions.systemPromptOverlay ?? '', /connecting AINSEP gives the AI access to their real Chrome/u);
    if (id === 'claude') assert.equal(runOptions.disallowedTools?.includes(claudeInChromeTools), expected !== 'claude-in-chrome');
  }
}

const doNotProbe = () => { throw new Error('An isolated or non-interactive turn must not probe live browsers'); };
const isolatedPorts = { ...turnPorts, browserAvailability: {
  ainsepConnected: doNotProbe, claudeInChromeAvailable: doNotProbe, codexBrowserAvailable: doNotProbe, playwrightAvailable: doNotProbe,
} };
const fixture = bindDesktopTurnPolicy({ ...isolatedPorts, evalBrowser: { ainsep: { origin: 'http://localhost:1', root: '.' } } });
for (const id of ['claude', 'codex']) {
  const { scope, runOptions } = await plannedTurn({ policy: fixture, id });
  assert.equal(scope?.browserControl, 'none');
  assert.equal(runOptions.chromeIntegration, false);
  assert.equal(exposesTabTool(scope, 'tab.snapshot', doNotProbe), false);
  assert.doesNotMatch(runOptions.systemPromptOverlay ?? '', /Playwright|browser\.control_status/u);
  assert.equal(runOptions.nativeCapabilities?.web, false);
  assert.match(runOptions.systemPromptOverlay ?? '', /only the isolated ainsep-browser MCP/);
  const overlay = runOptions.systemPromptOverlay ?? '';
  assert.match(overlay, /actionItems\.inspect.*actionItems\.readSource.*actionItems\.decide.*confirmation card/u);
  assert.match(overlay, /deck\.list.*deck\.open.*not the Library page/u);
  assert.match(overlay, /schedule\.create directly with text and at.*Do not ask an extra question.*The command saves the reminder directly/u);
  assert.doesNotMatch(overlay, /Let the approval card collect consent/u);
  assert.doesNotMatch(overlay, /schedule\.overview before saving any schedule/u);
  assert.match(overlay, /call memory\.search.*even in a new chat/u);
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

async function checkEngine(id: string) {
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
      return Response.json({ id: toolId, description: 'Test fixture descriptor stub returned in memory during the turn-one launch-budget gate.\nUse when: Running check-turn-one-tools.mts to assemble the Jini bridge manifest and count turn-one MCP schemas without starting live tools.\nDon\'t use when: A real startup tool call is needed — this test stub has no handler; invoke the real startup tools assistant_render_ui, assistant_ask_choice, or tool_gaps_list instead.\nArguments: None (empty object {} in the stub inputSchema).\nReturns: Static descriptor metadata only ({ id, description, inputSchema }); never executes or returns a tool result.\nSide effects: None (in-memory test stub).\nFails when: Descriptor fetch throws an assertion error if toolId is not in startupToolIds; this stub cannot be executed as a live tool.\nKeywords: turn-one gate stub, startup descriptor fixture, mcp schema count test. Examples: "Fetch an in-memory startup tool descriptor in the turn-one gate"; "Count turn-one bridge schemas with stubbed startup descriptors".', inputSchema: { type: 'object', properties: {} } });
    },
  });
  const canonical = new Set<string>(Object.values(META_TOOLS));
  const toolNames = [...required.tools.filter(({ name }) => !canonical.has(name)), ...surface.tools].map(({ name }) => name);
  const base = toolNames.length + Number(options.resultPaging === true);
  const concrete = options.delegatedTools?.initialTools?.length ?? 0;
  const total = base + concrete;
  const expected = def.promptViaStdin && def.promptInputFormat === 'stream-json' ? bridgeToolIds : [...bridgeToolIds, 'check_messages'];
  assert.deepEqual(toolNames.sort(), [...expected].sort(), `${id} bridge tool parity changed`);
  assert.equal(options.resultPaging, true, `${id} bridge lost result paging`);
  assert.equal(concrete, startupToolIds.length, `${id} startup manifest omitted configured tools`);
  assert.ok(total <= limit, `${id} turn-1 MCP schema count ${total} exceeds ${limit}`);
  console.log(`${id}: ${total}/${limit} turn-1 MCP schemas (${base} bridge, ${concrete} DIFM, 0 startup browser schemas)`);
}

// Every engine is checked, even after one fails.
for (const id of ['claude', 'codex', 'antigravity']) {
  await checkEngine(id).catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
