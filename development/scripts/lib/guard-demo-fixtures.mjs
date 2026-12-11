// Metadata and selector smoke checks only. Do not import evals/run.mjs or launch a host.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { DEMO_CASE_COUNT, validateDemoMetadata } from '../../../evals/lib/demo-metadata.mjs';
import { loadScenarios, selectRuns } from '../../../evals/lib/scenarios.mjs';

export async function demoFixtureMetadata() {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const evals = path.join(repo, 'evals');
  const cases = await loadScenarios({ dir: path.join(evals, 'scenarios') });
  const select = ({ suite, allTiers }) => selectRuns({ cases, suite, allTiers, engine: 'codex', repeat: 1 });
  const demo = select({ suite: 'demo' });
  assert.equal(demo.length, DEMO_CASE_COUNT);
  assert.equal(new Set(demo.map(({ c }) => c.id)).size, DEMO_CASE_COUNT);
  assert.ok(demo.every(({ c }) => c.file.startsWith('demo-script-') && !c.skip));
  assert.equal(demo.filter(({ c }) => c.browserFixture).length, 2);
  assert.deepEqual(select({ suite: 'demo', allTiers: true }), demo);
  assert.ok(select({ allTiers: true }).every(({ c }) => c.suite !== 'demo'));
  assert.ok(select({ suite: 'ainsep', allTiers: true }).every(({ c }) => c.suite === 'ainsep'));

  const c = demo[0].c;
  assert.throws(() => validateDemoMetadata({ ...c, clock: { ...c.clock, now: '2026-02-30T00:00:00Z' } }, c.id), /clock needs/u);
  assert.throws(() => validateDemoMetadata({ ...c, fixtureRequirements: 'absent' }, c.id), /unknown fixtureRequirements/u);
  assert.throws(() => validateDemoMetadata({ ...c, fixtureCheckpoints: [] }, c.id), /fixtureCheckpoints must declare/u);
  const signing = demo.find(({ c }) => c.fixtureRequirements === 'signing').c;
  assert.throws(() => validateDemoMetadata({ ...signing, turns: signing.turns.map(({ ownerCheckpoint, ...step }) => step) },
    signing.id), /ownerCheckpoint/u);
  for (const script of ['run.mjs', 'lib/demo-fixture.mjs', 'lib/demo-clock.mjs', 'lib/demo/seed.mjs',
    'lib/demo/artifacts.mjs', 'lib/demo/reminders.mjs', 'lib/demo/calendar-companion.mjs', 'fixtures/eval-host.mjs']) {
    const code = readFileSync(path.join(evals, script), 'utf8');
    const source = ts.createSourceFile(script, code, ts.ScriptTarget.Latest, true);
    assert.deepEqual(source.parseDiagnostics.map(({ messageText }) => messageText), [], script);
  }
  console.log(`Demo fixture metadata: ${DEMO_CASE_COUNT} exact Codex cases, CLI selector isolation and malformed metadata guards confirmed. No eval launch.`);
}
