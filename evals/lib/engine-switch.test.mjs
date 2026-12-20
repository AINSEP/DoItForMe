import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engineSwitchPlan } from './engine-switch.mjs';

const turns = [{ say: 'first' }, { engine: 'other' }, { say: 'second' }, { engine: 'other' }, { reply: 'third' }];

test('an engine switch can start on OpenCode and hand off to Claude and Codex', () => {
  assert.deepEqual(engineSwitchPlan({ startingEngine: 'opencode', turns, expectedTurns: 3 }), ['opencode', 'claude', 'codex']);
});

test('an engine switch keeps the Claude to Codex handoff', () => {
  assert.deepEqual(engineSwitchPlan({ startingEngine: 'claude', turns, expectedTurns: 3 }), ['claude', 'codex', 'claude']);
});

test('an engine switch rejects an engine that cannot switch', () => {
  assert.throws(() => engineSwitchPlan({ startingEngine: 'agy', turns, expectedTurns: 3 }),
    /Engine switch check requires a planned engine change and the matching number of prompts/);
});
