import assert from 'node:assert/strict';
import test from 'node:test';
import { cliAccessKeys, type CliAccess } from '@difm/contracts';
import { backgroundToolProfile, chatEngineOptions, desktopToolProfile, openCodeRunOptions, runsIsolatedOpenCode, usesChatBridge } from '../core/engine-policy.ts';

const options = (agentId: string) => chatEngineOptions({
  agentId, approvedTools: [], evalBrowser: undefined, fixtureBrowser: false, browserControl: 'none' });

test('chat keeps subagents off on claude and codex until browser approvals are enforced', () => {
  for (const agentId of ['claude', 'codex']) assert.equal(options(agentId).nativeCapabilities?.subagents, false, agentId);
});

test('agy is asked for no native-tool switch it cannot enforce', () => {
  assert.deepEqual(options('antigravity'), { nativeCapabilities: { userMcp: true } });
});

const allOn = Object.fromEntries(cliAccessKeys.map((key) => [key, true]));
const typed = (agentId: string, cliAccess?: CliAccess, more: Partial<Parameters<typeof chatEngineOptions>[0]> = {}) => chatEngineOptions({
  agentId, approvedTools: [], evalBrowser: undefined, fixtureBrowser: false, browserControl: 'none', cliAccess, ...more });

test('with every switch off, a typed turn is planned exactly like any other turn', () => {
  for (const agentId of ['claude', 'codex']) {
    for (const off of [{}, { shell: false, web: false }]) assert.deepEqual(typed(agentId, off), options(agentId), agentId);
    assert.equal(options(agentId).nativeToolAccess, false, agentId);
    assert.equal(options(agentId).permissionMode, undefined, agentId);
  }
});

test('every switch on gives claude and codex their own tools, personal MCP servers and the login environment', () => {
  for (const agentId of ['claude', 'codex']) {
    const run = typed(agentId, allOn);
    assert.equal(run.permissionMode, 'bypass', agentId);
    assert.equal(run.nativeToolAccess, true, agentId);
    assert.deepEqual(run.nativeCapabilities, allOn, agentId);
  }
});

test('a switch left off stays off, and Claude keeps the tools that would get round it denied', () => {
  const run = typed('claude', { fileWrite: true });
  assert.equal(run.nativeCapabilities?.shell, false);
  assert.equal(run.nativeCapabilities?.subagents, false);
  for (const tool of ['WebFetch', 'Monitor', 'PowerShell', 'REPL', 'Artifact']) assert.ok(run.disallowedTools?.includes(tool), tool);
  const open = typed('claude', { shell: true, web: true });
  for (const tool of ['WebFetch', 'Monitor', 'PowerShell', 'REPL']) assert.equal(open.disallowedTools?.includes(tool), false, tool);
  assert.ok(open.disallowedTools?.includes('Artifact'));
});

test('personal MCP servers and the login environment follow their own switches', () => {
  const run = typed('claude', { shell: true });
  assert.equal(run.nativeCapabilities?.userMcp, false);
  assert.equal(run.nativeCapabilities?.loginEnvironment, false);
  assert.equal(typed('codex', { userMcp: true }).nativeCapabilities?.userMcp, true);
});

test('subagents stay off while Claude controls Chrome', () => {
  assert.equal(typed('claude', allOn, { browserControl: 'claude-in-chrome' }).nativeCapabilities?.subagents, false);
});

test('evaluation runs and engines that cannot enforce each switch stay restricted', () => {
  const evalBrowser = {} as NonNullable<Parameters<typeof chatEngineOptions>[0]['evalBrowser']>;
  assert.equal(typed('claude', allOn, { evalBrowser }).permissionMode, undefined);
  assert.equal(typed('claude', allOn, { evalBrowser }).nativeToolAccess, false);
  assert.equal(typed('antigravity', allOn).permissionMode, undefined);
  assert.equal(typed('opencode', allOn, { model: 'opencode/fixture-free' }).permissionMode, undefined);
});

test('a paid OpenCode model names every switch, so it is never planned without a limit', () => {
  const allOff = Object.fromEntries(cliAccessKeys.map((key) => [key, false]));
  const evalBrowser = {} as NonNullable<Parameters<typeof chatEngineOptions>[0]['evalBrowser']>;
  for (const model of ['opencode/fixture-paid', 'anthropic/fixture-paid', undefined]) {
    const agent = { id: 'opencode', model };
    assert.equal(usesChatBridge(agent), true);
    assert.equal(desktopToolProfile(agent), 'full');
    assert.equal(backgroundToolProfile(agent), 'none');
    assert.equal(runsIsolatedOpenCode(agent), false);
    assert.deepEqual(openCodeRunOptions(agent), {});
    const run = typed('opencode', allOn, { model });
    assert.deepEqual([run.permissionMode, run.nativeToolAccess, run.nativeCapabilities], ['bypass', true, allOn]);
    for (const key of cliAccessKeys) assert.equal(typed('opencode', { ...allOn, [key]: false }, { model }).nativeCapabilities?.[key], false, key);
    // No switches to read, or an eval: every capability is off, which Jini refuses.
    for (const refused of [typed('opencode', undefined, { model }), typed('opencode', allOn, { model, evalBrowser })]) {
      assert.deepEqual([refused.nativeToolAccess, refused.nativeCapabilities], [false, allOff]);
    }
  }
});

test('a free opencode/ model keeps its private provider, disabled native tools and fresh session', () => {
  const agent = { id: 'opencode', model: 'opencode/fixture-free' };
  assert.equal(usesChatBridge(agent), true);
  assert.equal(backgroundToolProfile(agent), 'full');
  assert.equal(runsIsolatedOpenCode(agent), true);
  assert.deepEqual(typed(agent.id, allOn, { model: agent.model }), {
    chromeIntegration: false, nativeToolAccess: false, resumeSessionId: undefined,
    nativeCapabilities: { userMcp: false, userSettings: false, web: true, workflows: false, subagents: false },
    openCodeIsolatedProviders: { opencode: { models: { 'fixture-free': { name: 'fixture-free' } } } },
  });
});
