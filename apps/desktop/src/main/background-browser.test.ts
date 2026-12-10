import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BrowserAccess } from '@difm/contracts';
import { taskTurnPlan } from '@difm/tasks/tools';
import { permitsBackgroundTab } from './background-browser.ts';
import { bindDesktopTurnPolicy, type DesktopRunScope } from './desktop-agent-turn-policy.ts';

const availability = {
  ainsepConnected: async () => false,
  claudeInChromeAvailable: async () => { assert.fail('Unmediated native Chrome cannot enforce the unattended boundary'); },
  codexBrowserAvailable: () => { assert.fail('A shared interactive tab is not a background browser'); },
  playwrightAvailable: () => true,
};
const policy = bindDesktopTurnPolicy({
  readPath: () => undefined,
  taskTurnPlan: (input) => {
    const plan = taskTurnPlan(input);
    // The desktop policy must add guidance without modifying the task planner's options.
    Object.freeze(plan.runOptions);
    return Object.freeze(plan);
  },
  browserAvailability: availability,
});
const base = { externalWritesAllowed: false, toolProfile: 'full' } as const;

async function planRun(raw: DesktopRunScope) {
  const scope = policy.snapshotScope({ scope: raw });
  const plan = await policy.plan({
    input: { agentId: 'codex', prompt: 'Read the page and click the sample link.' }, scope, workDir: '.', signals: null,
  } as Parameters<typeof policy.plan>[0]);
  assert.ok(scope);
  return { scope, plan };
}

for (const [kind, run] of [
  ['scheduled job', { scheduled: true }] as const,
  ['Tasks board', { task: { id: 'sample', attemptId: 'attempt' } }] as const,
]) {
  for (const [access, expected] of [[undefined, false], ['full', true]] as const) {
    test(kind + ' ' + (access ?? 'default') + ' browser mode reaches the dispatch gate', async () => {
      const { scope, plan } = await planRun({ ...base, ...run, browserAccess: access });
      assert.equal(scope.browserAccess, access ?? 'read-only');
      assert.equal(scope.browserControl, 'playwright');
      assert.match(plan.runOptions?.systemPromptOverlay ?? '', expected ? /Full browser access/u : /Read-only browser access/u);
      assert.ok(plan.runOptions?.allowedTools?.includes('mcp__jini__search_tools'));
      const dispatched: string[] = [];
      const execute = (operation: 'navigate' | 'snapshot' | 'click') => {
        if (!permitsBackgroundTab(scope.browserAccess, operation)) throw new Error('Browser access refused.');
        dispatched.push(operation);
      };
      execute('navigate');
      execute('snapshot');
      if (expected) execute('click');
      else assert.throws(() => execute('click'), /refused/u);
      assert.deepEqual(dispatched, expected ? ['navigate', 'snapshot', 'click'] : ['navigate', 'snapshot']);
    });
  }
}
test('None and channel messages do not acquire a provider even when a browser is available', async () => {
  for (const run of [{ scheduled: true, browserAccess: 'none' as BrowserAccess }, { channelMessage: true, browserAccess: 'full' as BrowserAccess }] as const) {
    const { scope } = await planRun({ ...base, ...run });
    assert.equal(scope.browserControl, 'none');
  }
});
