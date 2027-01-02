import { collectTurnGuidance } from './composition/turn-guidance.ts';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { askChoiceToolId, cliAccessKeys, type CliAccess } from '@difm/contracts';
import { taskTurnPlan } from '@difm/tasks/tools';
import { bindDesktopTurnPolicy, isRestrictedRun, type DesktopRunScope } from './desktop-agent-turn-policy.ts';

test('fresh and resumed desktop turns retain Trash and choice-card guidance', async () => {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan: () => { throw new Error('Not a task runner turn'); }, toolIds: [askChoiceToolId] });
  const scope: DesktopRunScope = { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat',
    approveInChat: async () => false, liveDocument: async () => { throw new Error('No live document needed'); } };
  const args = { input: { agentId: 'codex', prompt: 'Remove my appointment.' }, signals: null, workDir: '/tmp', runId: 'run' };
  for (const resumeSessionId of [undefined, 'prior-session']) {
    const { prompt, runOptions } = await policy.plan({ ...args, scope: { ...scope, resumeSessionId } });
    const instructions = `${runOptions.systemPromptOverlay ?? ''}\n${prompt}`;
    assert.match(instructions, /After moving something to Trash, stay on the current page\. Do not open Trash unless asked\./u);
    assert.match(instructions, /If the answer would change the result or the action is hard to reverse, use assistant_ask_choice.*Change nothing until the user answers\. Never ask for what you can look up\./u);
    assert.match(instructions, /deck\.open only when asked.*deck\.export by ID and saved revision.*current conversation.*Markdown link/u);
    assert.match(instructions, /A clarification is not approval/u);
    assert.match(instructions, /browser\.control_status.*open the source in the connected browser.*inspect the page or video frames/u);
  }
  const [skill, reference] = await Promise.all([
    readFile(new URL('../../../../plugins/agent/difm-playbook/skills/difm-playbook/SKILL.md', import.meta.url), 'utf8'),
    readFile(new URL('../../../../plugins/agent/difm-playbook/skills/difm-playbook/references/trash.json', import.meta.url), 'utf8'),
  ]);
  for (const text of [skill, JSON.parse(reference).en]) assert.match(text, /stay on the current page\. Do not open Trash unless asked\./u);
});

test('a scheduled run with tools is told to act, and one without tools only drafts', async () => {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan: () => { throw new Error('Not a task runner turn'); } });
  const system = async (toolProfile: 'full' | 'none') => {
    const scope = policy.snapshotScope({ scope: { externalWritesAllowed: false, scheduled: true, toolProfile, libraryChatId: 'schedule' } });
    const { runOptions } = await policy.plan({ input: { agentId: 'codex', prompt: 'Add the review to my calendar.' }, signals: null, workDir: '/tmp', runId: 'run', scope });
    return runOptions?.systemPromptOverlay ?? '';
  };
  assert.match(await system('full'), /Do what the request asks with the app’s tools/u);
  assert.doesNotMatch(await system('full'), /Only return text/u);
  assert.match(await system('none'), /Only return text/u);
});

test('scheduled and phone runs are told the current time, how to use the calendar and where to read sources', async () => {
  const calendar = { turn: 'CALENDAR GUIDANCE', time: () => 'CURRENT TIME', move: '' };
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(calendar), readPath: () => undefined, taskTurnPlan: () => { throw new Error('Not a task runner turn'); } });
  const runs: DesktopRunScope[] = [
    { externalWritesAllowed: false, scheduled: true, toolProfile: 'full', libraryChatId: 'schedule' },
    { externalWritesAllowed: false, toolProfile: 'phone', phone: { check: () => {} } as DesktopRunScope['phone'], libraryChatId: 'run' },
  ];
  for (const scope of runs) {
    const { prompt, runOptions } = await policy.plan({ input: { agentId: 'codex', prompt: 'What is on tomorrow?' }, signals: null, workDir: '/tmp', runId: 'run', scope: policy.snapshotScope({ scope }) });
    // The time goes with the message; the guidance stays in the system prompt, which must not change between turns.
    assert.equal(prompt, 'CURRENT TIME\n\nWhat is on tomorrow?');
    assert.match(runOptions?.systemPromptOverlay ?? '', /CALENDAR GUIDANCE/u);
    assert.doesNotMatch(runOptions?.systemPromptOverlay ?? '', /CURRENT TIME/u);
    assert.match(runOptions?.systemPromptOverlay ?? '', /source reader/u);
  }
});

test('an open chat plans each message with the current skill inventory', async () => {
  let current = 'Current approved skills: weekly-review.';
  const policy = bindDesktopTurnPolicy({
    routing: collectTurnGuidance(),
    readPath: () => undefined,
    taskTurnPlan: () => { throw new Error('Not a task runner turn'); },
    skillInventory: () => current,
  });
  const scope: DesktopRunScope = { externalWritesAllowed: false, libraryChatId: 'chat', resumeSessionId: 'open-session' };
  const args = { input: { agentId: 'codex', prompt: 'Help me with my weekly review.' }, signals: null, workDir: '.', scope };
  const first = await policy.plan({ ...args, runId: 'first' });
  assert.match(first.prompt, /Current approved skills: weekly-review\./u);

  current = 'Current approved skills: quarterly-review.';
  const next = await policy.plan({ ...args, runId: 'next' });
  assert.equal(next.runOptions.resumeSessionId, 'open-session');
  assert.match(next.prompt, /Current approved skills: quarterly-review\./u);
  assert.doesNotMatch(next.prompt, /Current approved skills: weekly-review\./u);
  assert.match(first.prompt, /Current approved skills: weekly-review\./u);
});

test('group instructions require a composer command and receive its engine and run id', async () => {
  const calls: unknown[] = [];
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined, taskTurnPlan: () => {
    throw new Error('Not a task turn');
  }, skillInstructions: async (input) => { calls.push(input); return 'Group instructions.'; } });
  const prompt = '/skill-group-example Write my plan';
  const args = { input: { agentId: 'codex', prompt }, signals: null, workDir: '.', runId: 'selected-run' };
  const scope: DesktopRunScope = { externalWritesAllowed: false, memoryQuery: prompt };
  assert.doesNotMatch((await policy.plan({ ...args, scope })).prompt, /Group instructions/u);
  assert.match((await policy.plan({ ...args, scope: { ...scope, skillGroupFromComposer: true } })).prompt, /Group instructions/u);
  assert.deepEqual(calls, [{ prompt, runId: 'selected-run', scopedTools: true, allowGroup: true }]);
});

test('eval host admission rejects unsupported engines before path setup', async () => {
  const scope: DesktopRunScope = { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat',
    approveInChat: async () => false, liveDocument: async () => { throw new Error('No live document needed'); } };
  const args = { signals: null, workDir: '/tmp', runId: 'run' };
  const base = { routing: collectTurnGuidance(), taskTurnPlan: () => { throw new Error('Not a task runner turn'); }, toolIds: [askChoiceToolId] };
  let reads = 0;
  const policy = bindDesktopTurnPolicy({ ...base, readPath: () => { reads += 1; return undefined; },
    evalBrowser: { ainsep: { origin: 'https://example.test', root: '/tmp/ainsep' } } });
  for (const model of [undefined, 'opencode/fixture-paid', 'anthropic/fixture-paid']) await assert.rejects(async () => policy.plan({ ...args, input: { agentId: 'opencode', prompt: 'Open the page.' }, scope: { ...scope, model } }),
    { message: 'This eval host supports only Claude Code, Codex, Gemini (Antigravity) and free OpenCode models.' });
  await assert.rejects(async () => policy.plan({ ...args, input: { agentId: 'antigravity', prompt: 'Open the page.' }, scope }),
    { message: 'AINSEP fixture runs require Claude Code or Codex. Gemini cannot enforce per-run browser isolation.' });
  assert.equal(reads, 0);
  for (const agentId of ['codex', 'claude']) {
    const { runOptions } = await policy.plan({ ...args, input: { agentId, prompt: 'Open the page.' }, scope });
    assert.match(runOptions.systemPromptOverlay ?? '', /You are the Do It For Me chat assistant\./u);
  }
  const withoutAinsep = bindDesktopTurnPolicy({ ...base, readPath: () => undefined, evalBrowser: {} });
  await assert.doesNotReject(async () => withoutAinsep.plan({ ...args, input: { agentId: 'antigravity', prompt: 'Open the page.' }, scope }));
});

// No personal MCP servers and no native tools (so nothing to delete with): these runs need no approval card.
function assertNoCliAccess(options: { permissionMode?: unknown; nativeToolAccess?: unknown; nativeCapabilities?: { userMcp?: boolean }; credentialEnv?: Record<string, unknown> } | undefined, restricted: boolean) {
  assert.deepEqual([options?.permissionMode, options?.nativeToolAccess, options?.nativeCapabilities?.userMcp, options?.credentialEnv?.LOGIN_ONLY, restricted], ['restricted', false, false, undefined, true]);
}

// A policy over switches the test can change, and a planner for one run of a given scope.
function cliAccessPlanner() {
  let saved: CliAccess = {};
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => '/app/bin', taskTurnPlan, cliAccess: () => saved,
    readLoginEnv: async () => ({ LOGIN_ONLY: 'yes', PATH: '/login/bin', Path: '/login/bin' }) });
  const planned = (scope: DesktopRunScope) => policy.plan({ input: { agentId: 'claude', prompt: 'List the files.' }, signals: null, workDir: '/tmp', runId: 'run', scope: policy.snapshotScope({ scope }) });
  const restricted = (scope: DesktopRunScope) => isRestrictedRun(scope, () => saved);
  const allOff = () => { saved = Object.fromEntries(cliAccessKeys.map((key) => [key, false])); };
  return { planned, restricted, allOff };
}

test('full CLI access reaches a message the person typed, unless every switch is off', async () => {
  const { planned, restricted, allOff } = cliAccessPlanner();
  const chat: DesktopRunScope = { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat' };
  const typed: DesktopRunScope = { ...chat, typedByPerson: true };
  // Nothing saved: Jini's local-app default is every switch on.
  const open = await planned(typed);
  assert.equal(open.runOptions?.permissionMode, 'bypass');
  assert.equal(open.runOptions?.nativeToolAccess, true);
  assert.equal(open.runOptions?.nativeCapabilities?.userMcp, true);
  // The shell adds variables but not PATH: the CLI that starts is the one the app found.
  const { LOGIN_ONLY, PATH, Path } = open.runOptions?.credentialEnv ?? {};
  assert.deepEqual([LOGIN_ONLY, PATH, Path], ['yes', '/app/bin', undefined]);
  assert.equal(restricted(typed), false);
  allOff();
  assert.equal((await planned(typed)).runOptions?.permissionMode, 'restricted');
  assert.equal(restricted(typed), true);
});

test('full CLI access reaches unmarked, scheduled, messaging, phone and task runs, unless every switch is off', async () => {
  const { planned, restricted, allOff } = cliAccessPlanner();
  const chat: DesktopRunScope = { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat' };
  const runs: DesktopRunScope[] = [chat,
    { ...chat, scheduled: true, browserAccess: 'none' },
    { ...chat, channelMessage: {} as DesktopRunScope['channelMessage'] },
    { ...chat, toolProfile: 'phone', phone: { check: () => {} } as DesktopRunScope['phone'] },
    { ...chat, task: {} as DesktopRunScope['task'] },
  ];
  // A run no one is watching has the same access as a typed message; only the switches turn it off.
  for (const scope of runs) {
    const { runOptions } = await planned(scope);
    assert.deepEqual([runOptions.permissionMode, runOptions.nativeToolAccess, runOptions.nativeCapabilities?.shell, runOptions.nativeCapabilities?.userMcp,
      runOptions.credentialEnv?.LOGIN_ONLY, runOptions.disallowedTools?.includes('Read') ?? false, restricted(scope)],
    ['bypass', true, true, true, 'yes', false, false]);
  }
  allOff();
  for (const scope of runs) assertNoCliAccess((await planned(scope)).runOptions, restricted(scope));
});

test('helper calls with no tools get no CLI access', async () => {
  const { planned, restricted } = cliAccessPlanner();
  const chat: DesktopRunScope = { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat' };
  const helpers: DesktopRunScope[] = [{ ...chat, skillLearning: true }, { ...chat, ocrVision: true }, { ...chat, scheduled: true, toolProfile: 'none' }];
  for (const scope of helpers) assertNoCliAccess((await planned(scope)).runOptions, restricted(scope));
});

test('an eval run gets no CLI access, with nothing saved or with every switch on', async () => {
  for (const saved of [undefined, Object.fromEntries(cliAccessKeys.map((key) => [key, true])) as CliAccess]) {
    const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => '/app/bin', taskTurnPlan: () => { throw new Error('Not a task runner turn'); },
      cliAccess: () => saved, evalBrowser: {} });
    for (const agentId of ['claude', 'codex']) {
      const scope = policy.snapshotScope({ scope: { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat', typedByPerson: true } });
      const { runOptions } = await policy.plan({ input: { agentId, prompt: 'List the files.' }, signals: null, workDir: '/tmp', runId: 'run', scope });
      assert.deepEqual([runOptions.permissionMode, runOptions.nativeToolAccess, runOptions.nativeCapabilities?.userMcp], ['restricted', false, false]);
    }
  }
});

test('only OpenCode turns receive the key used by discovery', async () => {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => '/bin',
    readOpenCodeKey: () => 'fixture', taskTurnPlan: () => { throw new Error('Unexpected task'); } });
  const env = async (agentId: string) => (await policy.plan({ input: { agentId, prompt: 'Hello' },
    signals: null, workDir: '/tmp', runId: 'run', scope: { externalWritesAllowed: false } })).runOptions.credentialEnv;
  assert.deepEqual(await env('opencode'), { PATH: '/bin', OPENCODE_API_KEY: 'fixture' });
  assert.deepEqual(await env('codex'), { PATH: '/bin' });
});

test('a live chat keeps its system prompt while the workspace, skills, memory and plugins change', async () => {
  let current = 'first';
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => undefined,
    taskTurnPlan: () => { throw new Error('Unexpected task'); }, skillInventory: () => 'skills-' + current,
    browserAvailability: { ainsepConnected: async () => current === 'first', claudeInChromeAvailable: async () => false,
      codexBrowserAvailable: () => false, playwrightAvailable: () => true },
    pluginGuidance: () => 'discovery-' + current,
    memoryDigest: ({ query }) => 'memory-' + query, agentPluginGuidance: async ({ query }) => 'plugin-' + query });
  const turn = (resumeSessionId?: string) => policy.plan({
    input: { agentId: 'claude', prompt: 'Hello' }, signals: null, workDir: '.', runId: current,
    scope: { externalWritesAllowed: true, libraryChatId: 'chat', resumeSessionId, memoryQuery: current, browserChat: true,
      workspace: { page: 'slides', recordId: 'deck-' + current }, agentPlugins: { turnId: current } },
  });
  const first = await turn();
  current = 'second';
  const next = await turn('session');
  assert.ok(first.runOptions.systemPromptOverlay);
  assert.match(first.runOptions.systemPromptOverlay, /actionItems\.inspect/u);
  assert.doesNotMatch(first.prompt, /actionItems\.inspect/u);
  assert.match(first.prompt, /This turn uses AINSEP/u);
  assert.match(next.prompt, /This turn uses Playwright/u);
  assert.equal(next.runOptions.systemPromptOverlay, first.runOptions.systemPromptOverlay);
  for (const prefix of ['skills-', 'memory-', 'plugin-', 'discovery-', 'deck-']) {
    assert.ok(first.prompt.includes(prefix + 'first'));
    assert.ok(next.prompt.includes(prefix + 'second'));
    assert.ok(!next.prompt.includes(prefix + 'first'));
  }
});
