// Static launch-budget gate. Assemble the actual Jini bridge manifest with in-memory
// descriptors. No CLI, MCP companion, model, browser, profile or live daemon is started.
import assert from 'node:assert/strict';
import { AGENT_DEFS } from '@jini-ai/agent-runtime';
import { assembleRunToolHost } from '@jini-ai/mcp';
import { desktopStartupIds, desktopStartupToolIds } from '../../apps/desktop/src/main/chat-startup-tools.ts';
import { bindDesktopTurnPolicy } from '../../apps/desktop/src/main/desktop-agent-turn-policy.ts';

const limit = 24;
const catalogOnly = ['mcp__ainsep-browser__browser_snapshot', 'tab.snapshot', 'task.update'];
const startupToolIds = desktopStartupToolIds([...desktopStartupIds, ...catalogOnly]);
assert.deepEqual(startupToolIds, [...desktopStartupIds]);
const policy = bindDesktopTurnPolicy({ readPath: () => undefined, toolIds: startupToolIds });
const nonce = '0'.repeat(48);

for (const id of ['claude', 'codex', 'antigravity']) {
  const def = AGENT_DEFS.find((entry) => entry.id === id);
  assert.ok(def?.externalMcpInjection, `${id} must use the Jini MCP bridge`);
  const scope = policy.snapshotScope({ scope: { externalWritesAllowed: true, browserChat: true, toolProfile: 'full' } });
  const { runOptions } = await policy.plan({ input: { agentId: id, prompt: '' }, workDir: '.', scope, signals: null } as Parameters<typeof policy.plan>[0]);
  assert.ok(runOptions.chromeIntegration !== true, `${id} must not attach a second browser tool server`);
  assert.ok(!runOptions.allowedTools?.some((name) => name.startsWith('mcp__') && !name.startsWith('mcp__jini__')),
    `${id} must not allow another MCP server at startup`);
  const { required, options } = await assembleRunToolHost({ runId: 'turn-one-gate', resolveBaseUrl: () => 'http://127.0.0.1:1' }, {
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
  assert.equal(concrete, startupToolIds.length, `${id} startup manifest omitted configured tools`);
  assert.ok(total <= limit, `${id} turn-1 MCP schema count ${total} exceeds ${limit}`);
  console.log(`${id}: ${total}/${limit} turn-1 MCP schemas (${base} bridge, ${concrete} DIFM, 0 browser)`);
}
