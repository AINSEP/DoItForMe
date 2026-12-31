import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { after, before } from 'node:test';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const directory = process.env.DIFM_COVERAGE_EVIDENCE;
let fixture;
const test = coverageTests(directory, () => fixture?.page);

before(async () => { fixture = await createFixture(directory, 'opencode', { withCompanion: false, openCode: true }); });
after(() => fixture?.close());

async function launchRecord() {
  const root = dirname(fixture.host.profile);
  const { readdir } = await import('node:fs/promises');
  for (const name of await readdir(root)) {
    const text = await readFile(join(root, name, 'launch.json'), 'utf8').catch((error) => {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    });
    if (text) return JSON.parse(text);
  }
}

test('A free OpenCode model gets the app tools with native tools off and the same approval cards',
  ['task.create', 'task.delete'], async () => {
    await fixture.turn(async ({ call, approve }) => {
      const invoke = (toolId, input) => call('execute_delegated_tool', { toolId, input });
      const task = await invoke('task.create', { title: 'Water the plants' });
      await Promise.all([invoke('task.delete', { id: task.id }), approve(['Water the plants'])]);
      const launch = await launchRecord();
      assert.deepEqual(launch.enabled, ['opencode']);
      assert.equal(launch.permission['*'], 'deny');
      assert.equal(launch.permission['jini_*'], 'allow');
      assert.deepEqual(launch.args, ['acp']);
      assert.equal(launch.opened, 'session/new', 'An isolated OpenCode run never resumes');
      assert.equal(launch.model, 'opencode/coverage-free');
    }, { agentId: 'opencode', model: 'opencode/coverage-free' });
  });
