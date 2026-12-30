import { collectTurnGuidance } from './composition/turn-guidance.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserAccessDetail, browserEs, type BrowserAccess } from '@difm/contracts';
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
  routing: collectTurnGuidance(), readPath: () => undefined,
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
test('None does not acquire a provider even when a browser is available', async () => {
  const { scope } = await planRun({ ...base, scheduled: true, browserAccess: 'none' as BrowserAccess });
  assert.equal(scope.browserControl, 'none');
});

test('a channel message browses read-only, even if it asks for more', async () => {
  const { scope } = await planRun({ ...base, channelMessage: true, browserAccess: 'full' as BrowserAccess });
  assert.equal(scope.browserAccess, 'read-only');
  assert.equal(scope.browserControl, 'playwright');
  assert.equal(permitsBackgroundTab(scope.browserAccess, 'click'), false);
});

test('scheduled Claude tries AINSEP, scoped Claude in Chrome, then Playwright without native tools', async () => {
  for (const provider of ['ainsep', 'claude-in-chrome', 'playwright'] as const) {
    const probes: string[] = [];
    const bound = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan, browserAvailability: {
      ...availability,
      ainsepConnected: async () => { probes.push('ainsep'); return provider === 'ainsep'; },
      claudeInChromeAvailable: async () => { probes.push('claude-in-chrome'); return provider === 'claude-in-chrome'; },
      playwrightAvailable: () => { probes.push('playwright'); return true; },
    } });
    const scope = bound.snapshotScope({ scope: { ...base, scheduled: true } });
    const plan = await bound.plan({ input: { agentId: 'claude', prompt: 'Read a page.' }, scope, workDir: '.', signals: null,
    } as Parameters<typeof bound.plan>[0]);
    assert.equal(scope?.browserControl, provider);
    assert.equal(plan.runOptions?.chromeIntegration, false);
    assert.ok(plan.runOptions?.disallowedTools?.includes('mcp__claude-in-chrome__*'));
    assert.deepEqual(probes, ['ainsep', 'claude-in-chrome', 'playwright'].slice(0, probes.indexOf(provider) + 1));
  }
});

test('job approval explains the Chrome grant in the catalog for both command paths', () => {
  for (const id of ['schedule.create', 'schedule.update', 'work.setBrowserAccess']) {
    const read = browserAccessDetail('read-only', id, { kind: 'schedule' });
    const full = browserAccessDetail('full', id, { kind: 'schedule' });
    assert.match(read, /This job can read web pages in your Chrome/u);
    assert.match(full, /This job can act in your Chrome/u);
    assert.ok(Object.hasOwn(browserEs, read));
    assert.ok(Object.hasOwn(browserEs, full));
  }
  assert.doesNotMatch(browserAccessDetail('full', 'task.run'), /This job/u);
});
