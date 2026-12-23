import assert from 'node:assert/strict';
import test from 'node:test';
import { chatEngineOptions } from '../core/engine-policy.ts';

const options = (agentId: string) => chatEngineOptions({
  agentId, approvedTools: [], evalBrowser: undefined, fixtureBrowser: false, browserControl: 'none' });

test('chat keeps subagents off on claude and codex until browser approvals are enforced', () => {
  for (const agentId of ['claude', 'codex']) assert.equal(options(agentId).nativeCapabilities?.subagents, false, agentId);
});

test('agy is asked for no native-tool switch it cannot enforce', () => {
  assert.deepEqual(options('antigravity'), { nativeCapabilities: { userMcp: true } });
});
