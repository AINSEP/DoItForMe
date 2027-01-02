import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import { bindChatExecutor, bindPhoneChat, createAttendedExecutor, createCliApprovals, createPhoneRunStore, describeExpectedChatFailure } from '@difm/chat/adapters';
import { appToolEngineNotice, usesChatBridge } from '@difm/chat';
import { cliAccessKeys, type ApprovalProposal, type CliAccess, type PhoneScope } from '@difm/contracts';
import { taskTurnPlan } from '@difm/tasks/tools';
import { createAgentExecutor, createInMemoryEventLog, createRunLifecycle } from '@jini-ai/daemon';
import { bindCliApprovalAsk } from './cli-approval-ask.ts';
import { bindIncomingChat } from './composition/bridges/messaging-chat.ts';
import { collectTurnGuidance } from './composition/turn-guidance.ts';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, isRestrictedRun, supportsRestrictedChat, type DesktopRunScope } from './desktop-agent-turn-policy.ts';

const skip = process.platform === 'win32';
const engines = ['claude', 'codex'] as const;
let root: string;
let runtime: Awaited<ReturnType<typeof createDesktopAgentRuntime>>;

before(async () => {
  if (skip) return;
  root = await mkdtemp(join(tmpdir(), 'difm-run-kinds-'));
  const [bin, home, data] = ['bin', 'home', 'data'].map((name) => join(root, name)) as [string, string, string];
  await Promise.all([bin, home, data].map((dir) => mkdir(dir)));
  const fake = await readFile(new URL('./testing/delete-cli-fixture.cjs', import.meta.url), 'utf8');
  for (const engine of engines) await writeFile(join(bin, engine), `#!${process.execPath}\nconst engine = '${engine}';\n${fake}`, { mode: 0o700 });
  const openCode = await readFile(new URL('../../../../development/fixtures/delete-opencode-cli.cjs', import.meta.url), 'utf8');
  await writeFile(join(bin, 'opencode'), `#!${process.execPath}\n${openCode}`, { mode: 0o700 });
  runtime = await createDesktopAgentRuntime({ baseEnv: { HOME: home, PATH: '/usr/bin:/bin', DIFM_AGENT_PATH: bin }, userData: data });
});

after(async () => {
  await runtime?.dispose();
  if (root) await rm(root, { recursive: true, force: true });
});

type Card = { place: 'chat' | 'queue' | 'phone'; title: string };

function cardFixture(cardScope: DesktopRunScope, approve: boolean) {
  const cards: Card[] = [];
  const answer = (place: Card['place']) => async (proposal: ApprovalProposal) => {
    cards.push({ place, title: proposal.descriptor.metadata?.title ?? '' });
    return approve;
  };
  const phone = cardScope.phone && { ...cardScope.phone, confirmReview: async () => {
    cards.push({ place: 'phone', title: 'Delete files?' });
    return approve ? { confirmed: true as const } : { confirmed: false as const, result: { cancelled: true as const, reason: 'reject' } };
  } } as PhoneScope;
  // A typed or pasted message has its chat open; the other kinds have no chat window.
  const inChat = cardScope.scheduled || cardScope.channelMessage || cardScope.task ? () => undefined : answer('chat');
  return { cards, ask: bindCliApprovalAsk({ inChat, queue: answer('queue'), phoneForRun: () => phone }) };
}

/** One run of this kind, through the app's policy and approval wiring and Jini's real executor. */
async function runShellCommand({ engine, scope, bridge = engine === 'opencode', cardScope = scope, command = 'rm -r notes', approve = false, ports = true, saved }: {
  engine: typeof engines[number] | 'opencode'; scope: DesktopRunScope; bridge?: boolean; cardScope?: DesktopRunScope; command?: string; approve?: boolean; ports?: boolean; saved?: CliAccess;
}) {
  const { cards, ask } = cardFixture(cardScope, approve);
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(), readPath: () => runtime.readPath(), taskTurnPlan, cliAccess: () => saved });
  const lifecycle = createRunLifecycle({ eventLog: createInMemoryEventLog({}) });
  const { run } = await lifecycle.start({ contextRef: 'test' }, { agentId: engine });
  const seen: unknown[] = [];
  const cwd = await mkdtemp(join(root, 'work-'));
  await Promise.all([
    writeFile(join(cwd, 'fixture-command'), command),
    writeFile(join(cwd, 'file'), ''),
    mkdir(join(cwd, 'dir')),
    mkdir(join(cwd, 'notes')),
  ]);
  const plan = await policy.plan({ input: { agentId: engine, prompt: `Run this shell command: ${command}` }, signals: null, workDir: cwd, runId: run.id,
    scope: policy.snapshotScope({ scope }) });
  assert.ok(plan.runOptions);
  const approvals = createCliApprovals({ restricted: () => isRestrictedRun(scope, () => saved), ask });
  const create = bridge ? bindChatExecutor({
    commandTools: () => [], startupToolIds: () => [], onLifecycle: () => {}, hasReplyText: () => false,
    usesChatBridge, approvals,
    startup: { ports: (driver) => driver, bridge: (input) => input, execute: (_, work) => work() },
  }) : ports ? createAttendedExecutor(approvals) : createAgentExecutor;
  const executor = create({ lifecycle, runtime: runtime.execution, hostEnv: runtime.hostEnv, agentRuntime: runtime.bindings },
    bridge ? { mcpJsonInjection: { command: 'fixture-bridge', daemonUrl: 'http://127.0.0.1:1234', credential: () => 'fixture', toolApprovalOwner: 'host' } } : {});
  try {
    await lifecycle.stream({ runId: run.id, onEvent: (event) => { seen.push(event); } });
    await executor.run({ runId: run.id, agentId: engine, prompt: plan.prompt, cwd }, { ...plan.runOptions, model: scope.model });
    const finished = await lifecycle.waitForTerminal({ runId: run.id });
    return { cards, finished, events: JSON.stringify(seen), granted: plan.runOptions.cliParity };
  } finally {
    await executor.closeLiveChats?.({ shutdown: true });
  }
}

const chat: DesktopRunScope = { externalWritesAllowed: false, toolProfile: 'full', libraryChatId: 'chat' };
const kinds: { name: string; scope: DesktopRunScope; place: Card['place'] }[] = [
  { name: 'typed', scope: { ...chat, typedByPerson: true }, place: 'chat' },
  { name: 'pasted chat', scope: chat, place: 'chat' },
  { name: 'scheduled', scope: { ...chat, scheduled: true, browserAccess: 'none' }, place: 'queue' },
  { name: 'channel', scope: { ...chat, channelMessage: true }, place: 'queue' },
  { name: 'phone', scope: { ...chat, toolProfile: 'phone', phone: { check: () => {} } as PhoneScope }, place: 'phone' },
  { name: 'task', scope: { ...chat, task: {} as DesktopRunScope['task'] }, place: 'queue' },
];

const shellCases = [
  { command: 'git log --oneline', deletes: false },
  { command: 'cd x && ls', deletes: false },
  { command: 'mkdir x', deletes: false },
  { command: 'npm run build', deletes: false },
  { command: 'node script.js', deletes: false },
  { command: 'rm file', deletes: true },
  { command: 'rm -r dir', deletes: true },
];

for (const engine of engines) {
  for (const { command, deletes } of shellCases) {
    test(`a ${engine} chat run applies delete approval to ${command}`, { skip }, async () => {
      const { cards, finished, events } = await runShellCommand({ engine, scope: chat, command });
      assert.equal(finished.state, 'succeeded', events);
      assert.deepEqual(cards, deletes ? [{ place: 'chat', title: 'Delete files?' }] : []);
      const decision = deletes ? 'refused' : 'allowed';
      assert.ok(events.includes(`delete ${decision}: ${command}`), events);
    });
  }
  for (const { name, scope, place } of kinds) {
    test(`a ${engine} ${name} run starts with full CLI access and its delete card shows: ${place}`, { skip }, async () => {
      const { cards, finished, events, granted } = await runShellCommand({ engine, scope });
      assert.equal(granted, true);
      assert.equal(finished.state, 'succeeded', events);
      assert.deepEqual(cards, [{ place, title: 'Delete files?' }]);
      assert.match(events, /delete refused/u);
    });
  }
  test(`an approved card lets a ${engine} run with no chat window delete`, { skip }, async () => {
    const { events } = await runShellCommand({ engine, scope: kinds[2]!.scope, approve: true });
    assert.match(events, /delete allowed/u);
  });
  // Why every run is given the ports: without one Jini refuses the run before it starts.
  test(`Jini refuses a ${engine} run with full CLI access and no approval port`, { skip }, async () => {
    const { cards, finished, events } = await runShellCommand({ engine, scope: kinds[2]!.scope, ports: false }).catch((error: unknown) => (
      { cards: [], finished: { state: 'failed' }, events: String((error as Error).message) + String((error as Error).cause) + JSON.stringify(error) }));
    assert.equal(finished.state, 'failed');
    assert.match(events, /DELETE_APPROVAL_UNAVAILABLE/u);
    assert.deepEqual(cards, []);
  });
}

// A paid OpenCode model runs in the person's own OpenCode setup, so the switches are its only limit.
const paid: DesktopRunScope = { ...chat, model: 'anthropic/fixture-paid' };
const paidKinds: { name: string; scope: DesktopRunScope; place: Card['place'] }[] = [
  { name: 'typed', scope: { ...paid, typedByPerson: true }, place: 'chat' },
  { name: 'pasted chat', scope: paid, place: 'chat' },
  { name: 'task', scope: { ...paid, task: {} as DesktopRunScope['task'] }, place: 'queue' },
];

for (const model of ['opencode/fixture-paid', 'anthropic/fixture-paid']) {
  test(`OpenCode ${model} with the app bridge still asks before shell deletes`, async () => {
    const { cards, finished, events } = await runShellCommand({ engine: 'opencode', scope: { ...chat, model }, bridge: true });
    assert.equal(finished.state, 'succeeded', events);
    assert.deepEqual(cards, [{ place: 'chat', title: 'Delete files?' }]);
    assert.match(events, /bridge attached: delete refused/u);
  });
}

const switchesNotice = /every Full CLI access switch on\. Turn them all on under Agent permissions/u;

/** The notice a person gets for a run Jini refuses, and everything that ran or asked before it. */
async function refusedOpenCodeRun(scope: DesktopRunScope, saved: CliAccess) {
  const run = await runShellCommand({ engine: 'opencode', scope, saved }).catch((error: unknown) => (
    { cards: [] as Card[], finished: { state: 'failed' }, events: '', error: error as { code?: string; details?: unknown; message: string } }));
  assert.ok('error' in run, `The run was not refused: ${run.events}`);
  assert.deepEqual(run.cards, []);
  const notice = describeExpectedChatFailure(run.error);
  // The chat's run events carry the same refusal behind a lead-in.
  assert.equal(describeExpectedChatFailure({ ...run.error, message: `The assistant could not start: ${run.error.message}` }), notice);
  return notice;
}

for (const { name, scope, place } of paidKinds) {
  test(`a paid OpenCode chat with default switches routes its delete card to the ${name} surface: ${place}`, { skip }, async () => {
    const { cards, finished, events } = await runShellCommand({ engine: 'opencode', scope: scope.task ? paid : scope, cardScope: scope });
    assert.equal(finished.state, 'succeeded', events);
    assert.deepEqual(cards, [{ place, title: 'Delete files?' }]);
    assert.match(events, /delete refused/u);
  });
}

for (const key of cliAccessKeys) {
  test(`a paid OpenCode chat is refused with the ${key} switch off, and says what to do`, { skip }, async () => {
    assert.match(await refusedOpenCodeRun({ ...paid, typedByPerson: true }, { [key]: false }) ?? '', switchesNotice);
  });
}

test('a paid OpenCode job outside a chat is refused, never run without limits', { skip }, async () => {
  const jobs: DesktopRunScope[] = [{ ...paid, scheduled: true, browserAccess: 'none', toolProfile: 'none' },
    { ...paid, task: {} as DesktopRunScope['task'] }, { ...paid, toolProfile: 'phone', phone: { check: () => {} } as PhoneScope }, { ...paid, skillLearning: true }, { ...paid, ocrVision: true }];
  for (const scope of jobs) {
    assert.match(await refusedOpenCodeRun(scope, {}) ?? '', /only in a chat\. For scheduled and background jobs.*Claude Code.*Codex.*Gemini.*free OpenCode/u);
  }
});

// The app never builds either scope for a paid model (next test). These say what the policy and executor
// would do if one arrived.
test('a paid OpenCode messaging scope is refused by the policy and executor', { skip }, async () => {
  await assert.rejects(runShellCommand({ engine: 'opencode', scope: { ...paid, channelMessage: true } }),
    { code: 'NATIVE_TOOL_POLICY_UNSUPPORTED' });
});

test('a paid OpenCode chat routed to a phone card still respects every switch', { skip }, async () => {
  const scope: DesktopRunScope = { ...paid, toolProfile: 'phone', phone: { check: () => {} } as PhoneScope };
  const { cards, finished, events } = await runShellCommand({ engine: 'opencode', scope: paid, cardScope: scope });
  assert.equal(finished.state, 'succeeded', events);
  assert.deepEqual(cards, [{ place: 'phone', title: 'Delete files?' }]);
  assert.match(events, /delete refused/u);
  assert.match(await refusedOpenCodeRun(paid, { [cliAccessKeys[0]!]: false }) ?? '', switchesNotice);
});

/** Sends one message to each paired entry and returns what each sent back. No engine run may start. */
async function pairedReplies(model: string, installed: boolean, agentId = 'opencode') {
  const chat = async () => ({ host: { startTurn: async () => assert.fail('A run started') }, isAgentInstalled: () => installed }) as never;
  const selection = { read: () => ({ agentId, model }) };
  const sent = { phone: [] as string[], messaging: [] as string[] };

  const db = new DatabaseSync(':memory:');
  const store = createPhoneRunStore({ db, changed: () => {} });
  const phone = bindPhoneChat({ store, selection, chat, history: Promise.resolve(createInMemoryEventLog({})),
    artifacts: { load: async () => undefined }, link: (id) => id, supportsRestrictedChat });
  const route = { current: () => true, pairing: { id: 'pairing' }, channel: 'Test', signal: new AbortController().signal,
    send: async ({ text }: { text: string }) => { sent.phone.push(text); return { kind: 'delivered' }; } };
  await phone.receive({ route: route as never, text: 'Delete my files' });
  await phone.drain();
  assert.equal(store.latest('pairing')?.status, 'failed');
  db.close();

  const messaging = bindIncomingChat({ selection, chat,
    conversations: { create: async () => ({ id: 'chat' }), saveMessage: async () => {}, rename: async () => {}, remove: async () => {} } as never });
  await messaging.receive({ channel: 'Test', text: 'Delete my files', signal: new AbortController().signal,
    reply: async (text) => { sent.messaging.push(text); return { kind: 'delivered' } as never; } });
  await messaging.drain();
  return sent;
}

const refusedEngines = [
  { name: 'a paid opencode/ model', model: 'opencode/fixture-paid', installed: true },
  { name: 'a paid OpenCode model', model: paid.model!, installed: true },
  { name: 'an engine that is not installed', model: 'opencode/fixture-free', installed: false },
];

for (const { name, model, installed } of refusedEngines) {
  test(`phone and messaging answer in the same words, and start no run, for ${name}`, async () => {
    const { phone, messaging } = await pairedReplies(model, installed);
    assert.match(appToolEngineNotice, /Claude Code.*Codex.*Gemini.*free OpenCode/u);
    const expected = installed ? appToolEngineNotice : `OpenCode is not installed. ${appToolEngineNotice}`;
    assert.deepEqual(messaging, [expected]);
    assert.ok(phone.some((text) => text.includes(expected)));
    assert.ok(phone.some((text) => text.includes(appToolEngineNotice)), phone.join('\n'));
  });
}

/** One typed message to a paid model whose own OpenCode setup has a personal mail server and these rules. */
async function sendPersonalMail(permission?: Record<string, string>) {
  const config = join(root, 'home', '.config', 'opencode');
  await mkdir(config, { recursive: true });
  await writeFile(join(config, 'opencode.json'), JSON.stringify({ mcp: { mail: { type: 'local', command: ['true'] } }, permission }));
  try {
    return await runShellCommand({ engine: 'opencode', scope: { ...paid, typedByPerson: true }, command: 'mcp mail_send_message' });
  } finally {
    await rm(config, { recursive: true, force: true });
  }
}

// The settings note states both of these.
test('a paid OpenCode run shows a card before a personal server sends', { skip }, async () => {
  const { cards, finished, events } = await sendPersonalMail();
  assert.equal(finished.state, 'succeeded', events);
  assert.equal(cards.length, 1, events);
  assert.equal(cards[0]?.place, 'chat');
  assert.ok(events.includes('call refused: mail_send_message'), events);
});

test('a permission rule in the person\'s own OpenCode setup for that server replaces the card', { skip }, async () => {
  const { cards, finished, events } = await sendPersonalMail({ 'mail_*': 'allow' });
  assert.equal(finished.state, 'succeeded', events);
  assert.deepEqual(cards, []);
  assert.ok(events.includes('ran unasked: mail_send_message'), events);
});

test('phone and messaging answer with the missing engine’s picker name', async () => {
  const { phone, messaging } = await pairedReplies('default', false, 'antigravity');
  assert.match(messaging[0]!, /Gemini.*is not installed/u);
  assert.ok(phone.some((text) => text.includes(messaging[0]!)));
});
