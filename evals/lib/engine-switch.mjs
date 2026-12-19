const SWITCHABLE = ['claude', 'codex', 'opencode'];

/** Engines expected for each prompted turn of an engineSwitch case; throws when the plan cannot switch. */
export function engineSwitchPlan({ startingEngine, turns, expectedTurns }) {
  const expected = [];
  let engine = startingEngine;
  for (const step of turns ?? []) {
    if (step.engine) engine = step.engine === 'other' ? (engine === 'claude' ? 'codex' : 'claude') : step.engine;
    if (step.say || step.reply) expected.push(engine);
  }
  if (!SWITCHABLE.includes(startingEngine) || expected.length !== expectedTurns || new Set(expected).size < 2) {
    throw new Error('Engine switch check requires a planned engine change and the matching number of prompts.');
  }
  return expected;
}
