import assert from 'node:assert/strict';
import { it } from 'node:test';
import { bindPostWrite, showPostWriteWarning } from './post-write.ts';

type Ports = Parameters<typeof bindPostWrite>[0];

const plugin = { id: 'guard', name: 'Guard', enabled: true, root: '/fixture', mcpServers: [{ name: 'guard', localEntry: 'server.mjs' }],
  contributions: { postWrite: { tool: 'inspect', settingsFile: 'rules.json', commands: { 'notes.save': ['content'] }, nativeTools: {} } } };
const packages = { listBundled: () => [plugin], effectiveFile: async () => '{}' } as unknown as Ports['packages'];

function harness() {
  const reports: string[] = [];
  const call = (async () => { throw new Error('The hook process exited'); }) as unknown as Ports['call'];
  const inspect = bindPostWrite({ packages, call, report: ({ operation }) => reports.push(operation) });
  return { reports, inspect };
}

const write = { runId: 'run', operation: 'notes.save', input: { content: 'text' } };

it('records a hook that fails and leaves the completed write alone', async () => {
  const { reports, inspect } = harness();
  assert.equal(await inspect(write), undefined);
  assert.deepEqual(reports, ['plugins.post_write']);
});

it('records nothing for a cancelled write', async () => {
  const { reports, inspect } = harness();
  assert.equal(await inspect({ ...write, signal: AbortSignal.abort() }), undefined);
  assert.deepEqual(reports, []);
});

it('records a warning card that could not be shown', async () => {
  const reports: string[] = [];
  await showPostWriteWarning(async () => { throw new Error('The chat is closed'); }, 'warning',
    ({ operation }) => reports.push(operation));
  assert.deepEqual(reports, ['plugins.post_write_card']);
});
