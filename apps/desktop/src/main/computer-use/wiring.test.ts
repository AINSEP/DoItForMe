import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry, type Approval } from '@difm/commands';
import type { CommandCaller } from '../commands/service.ts';
import { computerUseChannels } from '../../contracts/computer-use.ts';
import { wireComputerUse } from './wiring.ts';

// The safety rules of computer control, driven through the same commands and owner requests the app uses.
type Element = { id: string; depth: number; role: string; label: string; value?: string; description?: string;
  protected?: boolean; enabled?: boolean; textEntry?: boolean; web?: boolean };
type Ports = Parameters<typeof wireComputerUse>[0];

const image = { mimeType: 'image/png' as const, data: 'iVBORw0KGgo=' };
const editor = { id: 'editor', name: 'Writer', identity: 'com.example.writer' };
const field: Element = { id: 'field', depth: 0, role: 'AXTextField', label: 'Draft title', enabled: true, textEntry: true };
const row: Element = { id: 'row', depth: 0, role: 'AXRow', label: 'First item', enabled: true };
const openButton = { ...row, id: 'open', role: 'AXButton', label: 'Open' };
const agent = (turn = 'turn'): CommandCaller => ({ actor: 'agent', origin: 'ai-run', scope: 'chat', turn });
const person: CommandCaller = { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'owner' };
const target = { app: 'editor', window: 'main' };

function fakeDesktop() {
  const state = { apps: [editor], title: 'Notes draft', elements: [field, row] as Element[], complete: true,
    sent: [] as string[], clipboard: 'copied words', failInput: false, failCapture: false, lists: 0, reads: 0,
    onRead: undefined as undefined | (() => void) };
  const input = async (name: string) => {
    state.sent.push(name);
    if (state.failInput) throw new Error('unverified');
  };
  const snapshot = async () => {
    state.reads++;
    state.onRead?.();
    return { title: state.title, elements: state.elements, complete: state.complete };
  };
  const features = ['screenshot', 'accessibility', 'listApps', 'listWindows', 'focusApp', 'click', 'doubleClick', 'type',
    'key', 'scroll', 'drag', 'waitFor', 'readClipboard'];
  const driver = {
    capabilities: Object.fromEntries(features.map((name) => [name, true])),
    listApps: async () => { state.lists++; return state.apps; },
    listWindows: async () => [{ id: 'main', title: state.title }],
    screenshot: async () => { if (state.failCapture) throw new Error('no capture'); return image; },
    snapshot,
    focusApp: () => input('focus'),
    act: (_target: unknown, action: { kind: string }) => input(action.kind),
    click: () => input('click'), doubleClick: () => input('double_click'), type: () => input('type'),
    key: () => input('key'), scroll: () => input('scroll'), drag: () => input('drag'),
    readClipboard: async () => state.clipboard,
    close() {},
  };
  return { state, driver };
}

async function host(context: TestContext, options: { db?: DatabaseSync; apps?: typeof editor[]; bundledDir?: string } = {}) {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-computer-'));
  const db = options.db ?? new DatabaseSync(':memory:');
  const { state, driver } = fakeDesktop();
  if (options.apps) state.apps = options.apps;
  const flags = { enabled: true, mode: true, clipboard: false, digest: 'digest' };
  const authorized: { target: string; operation: string; existingGrant?: boolean }[] = [];
  const permitted: string[] = [];
  const cards: Approval[] = [];
  let stopFromBanner = () => {};
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log() {},
    approve: async (card) => { cards.push(card); return false; } });
  const handlers = new Map<string, (event: unknown, raw: unknown) => Promise<unknown>>();
  const plugin = { id: 'computer-use', digest: 'digest', contributions: { computerUse: { adapter: 'providers.mjs', mcp: 'server.mjs' } } };
  const computer = await wireComputerUse({
    db, userData, registry,
    packages: { listBundled: () => [plugin], find: () => ({ enabled: flags.enabled, bundled: true, digest: flags.digest }),
      bundledDir: options.bundledDir ?? userData } as unknown as Ports['packages'],
    ipcMain: { handle: (channel: string, handler: never) => { handlers.set(channel, handler); } } as unknown as Ports['ipcMain'],
    assertSender() {}, publishChange() {}, env: {}, readPath: async () => undefined,
    controls: { hotkey: 'Fixture', show: async ({ stop }) => { stopFromBanner = stop; return () => {}; },
      approveClipboard: async () => flags.clipboard },
    modes: {
      store: { enabled: () => flags.mode }, publishActive() {},
      permit: (_mode: string, name: string) => { permitted.push(name); },
      runtimes: { driver: () => undefined },
      router: { perform: async (action: { target: string; operation: string; existingGrant?: boolean }, execute: () => Promise<unknown>) => {
        authorized.push({ target: action.target, operation: action.operation, existingGrant: action.existingGrant });
        return execute();
      } },
    } as unknown as Ports['modes'],
    providerOverride: options.bundledDir ? undefined : driver as unknown as NonNullable<Ports['providerOverride']>,
    approveActive: () => undefined,
  });
  context.after(async () => { await computer.close(); await rm(userData, { recursive: true, force: true }); });
  const owner = (input: unknown) => handlers.get(computerUseChannels.request)!({}, input) as Promise<any>;
  const run = (operation: string, input: unknown = {}, caller = agent()) =>
    registry.invoke('computer.' + operation, input, caller) as Promise<any>;
  const start = async () => { await owner({ type: 'apps' }); await owner({ type: 'start', apps: ['editor'] }); };
  const active = async () => (await owner({ type: 'state' })).active as boolean;
  const audit = async () => (await owner({ type: 'audit' }) as { operation: string; app: string; status: string; thumbnail: string | null }[])
    .map(({ operation, app, status, thumbnail }) => [operation, app, status, Boolean(thumbnail)]);
  return { driver, state, flags, db, owner, run, start, active, audit, computer, registry, authorized, permitted, cards,
    banner: () => stopFromBanner() };
}

// Each of these is refused by identity or name. The last two are this app itself.
const blocked = [
  ['com.apple.systempreferences', 'Settings'], ['SystemSettings.exe', 'Settings'], ['ApplicationFrameHost.exe', 'Frame'],
  ['windows.immersivecontrolpanel', 'Panel'], ['SecurityHealthUI', 'Security'], ['control.exe', 'Control'], ['Taskmgr.exe', 'Tasks'],
  ['regedit.exe', 'Registry'], ['com.apple.keychainaccess', 'Access'], ['CredentialUIBroker.exe', 'Broker'],
  ['com.example.password', 'Vault'], ['com.apple.Terminal', 'Shell'], ['powershell.exe', 'Shell'], ['C:\\Windows\\cmd.exe', 'Shell'],
  ['com.apple.ActivityMonitor', 'Monitor'], ['com.apple.ScriptEditor2', 'Editor'], ['com.trycua.cua-driver', 'Helper'],
  ['ai.difm.desktop', 'Do It For Me'], ['C:\\Apps\\do_it-for.me.exe', 'Host'], ['C:\\Windows\\explorer.exe', 'Files'],
  ['com.apple.finder', 'Finder'], ['com.example.a', '1 Password manager'], ['com.example.b', 'Sign in'], ['com.example.c', 'Checkout'],
  ['com.example.d', 'Pay bills'],
].map(([identity, name], index) => ({ id: 'blocked-' + index, identity: identity!, name: name! }));

test('blocked apps are never offered, listed to chat or granted', async (context) => {
  const h = await host(context, { apps: [editor, ...blocked] });
  assert.deepEqual(await h.owner({ type: 'apps' }), [{ id: 'editor', name: 'Writer' }]);
  assert.deepEqual(await h.run('available_apps'), [{ id: 'editor', name: 'Writer' }]);
  for (const app of blocked) await assert.rejects(h.owner({ type: 'start', apps: [app.id] }), /Refresh the app list/u, app.identity);
});

// An app that only names deleting is an ordinary app: Jini refuses the deleting clicks inside it.
test('the Trash app is offered and can be granted', async (context) => {
  const trash = { id: 'trash', name: 'Trash', identity: 'com.example.e' };
  const h = await host(context, { apps: [editor, trash] });
  const offered = [{ id: 'editor', name: 'Writer' }, { id: 'trash', name: 'Trash' }];
  assert.deepEqual(await h.owner({ type: 'apps' }), offered);
  assert.deepEqual(await h.run('available_apps'), offered);
  await h.owner({ type: 'start', apps: ['trash'] });
  assert.equal(await h.active(), true);
  assert.deepEqual(h.permitted, ['Trash']);
});

test('an app that turns into a blocked one before control starts is refused', async (context) => {
  const h = await host(context);
  await h.owner({ type: 'apps' });
  h.state.apps = [{ ...editor, identity: 'com.apple.Terminal' }];
  await assert.rejects(h.owner({ type: 'start', apps: ['editor'] }), /A selected app changed/u);
  assert.equal(await h.active(), false);
});

test('only the person starts control: no command grants, and every operation needs a session', async (context) => {
  const h = await host(context);
  assert.deepEqual(h.registry.list().map(({ id }) => id).filter((id) => /^computer\..*(?:start|grant)/u.test(id)), []);
  for (const [operation, input] of [['list_apps', {}], ['snapshot', target], ['click', { ...target, element: 'row' }]] as const) {
    await assert.rejects(h.run(operation, input), /HUMAN_REQUIRED/u, operation);
  }
  assert.deepEqual((await h.audit()).map(([, , status]) => status), ['refused', 'refused', 'refused']);
  assert.deepEqual(h.state.sent, []);
});

test('a grant covers only the chosen app, and agent calls on it pass through Action Modes', async (context) => {
  const h = await host(context);
  await h.start();
  assert.deepEqual(h.permitted, ['Writer']);
  await assert.rejects(h.run('snapshot', { app: 'other', window: 'main' }), /no grant/u);
  assert.deepEqual(h.authorized, []);
  await h.run('snapshot', target);
  h.computer.endRun('turn');
  await h.run('snapshot', target, person);
  assert.deepEqual(h.authorized, [{ target: 'Writer', operation: 'computer.snapshot', existingGrant: true }]);
});

const protectedScreens: [string, (state: ReturnType<typeof fakeDesktop>['state']) => void][] = [
  ['title', (state) => { state.title = 'Sign in to continue'; }],
  ['label', (state) => { state.elements = [field, { ...row, label: 'Send' }]; }],
  ['Sign in button', (state) => { state.elements = [{ ...openButton, label: 'Sign in' }]; }],
  ['Log in button description', (state) => { state.elements = [{ ...openButton, description: 'Ｌｏｇ in' }]; }],
  ['password field', (state) => { state.elements = [field, { ...row, protected: true }]; }],
  ['full-width letters', (state) => { state.title = 'Ｐａｙ now'; }],
];
for (const [name, show] of protectedScreens) {
  test(`a protected screen (${name}) hands over to the person and ends control`, async (context) => {
    const h = await host(context);
    await h.start();
    show(h.state);
    await assert.rejects(h.run('snapshot', target), /protected screen.*Computer control has stopped/u);
    assert.equal(await h.active(), false);
    assert.deepEqual(await h.audit(), [['snapshot', 'Writer', 'handoff', false]]);
  });
}

const deleteRow: Element = { ...row, description: 'delete forever' };
const refusedButtons: Element[] = [
  ...['Delete', 'Erase', 'Trash', 'Empty', 'Pay', 'Send'].map((label) => ({ ...openButton, label })),
  { ...openButton, description: 'delete forever' },
];
for (const button of refusedButtons) {
  test(`a window with a delete element stays under control, but its ${button.description ?? button.label} button is not clicked`, async (context) => {
    const h = await host(context);
    h.state.elements = [field, deleteRow, button];
    await h.start();
    await h.run('snapshot', target);
    assert.equal(await h.active(), true);
    await assert.rejects(h.run('click', { ...target, element: 'open' }), /could not establish that this control is safe/u);
    assert.deepEqual(h.state.sent, []);
  });
}

const unsafeInput: [string, string, Record<string, unknown>, (state: ReturnType<typeof fakeDesktop>['state']) => void][] = [
  ['a browser', 'click', { element: 'row' }, (state) => { state.apps = [{ ...editor, identity: 'com.google.Chrome' }]; }],
  ['web content', 'click', { element: 'row' }, (state) => { state.elements = [field, { ...row, web: true }]; }],
  ['an incomplete tree', 'click', { element: 'row' }, (state) => { state.complete = false; }],
  ['a disabled control', 'click', { element: 'row' }, (state) => { state.elements = [field, { ...row, enabled: false }]; }],
  ...['Delete', 'Pay', 'Send'].map((label): typeof unsafeInput[number] =>
    [`the ${label} button`, 'click', { element: 'open' },
      (state) => { state.elements = [{ ...openButton, label }]; }]),
  ['typing outside a text field', 'type', { element: 'row', text: 'draft' }, () => {}],
  ['a key outside a text field', 'key', { element: 'row', key: 'end' }, () => {}],
  ['scrolling a non-container', 'scroll', { element: 'row', direction: 'down', amount: 1 }, () => {}],
];
for (const [name, operation, extra, arrange] of unsafeInput) {
  test(`input on ${name} is handed over, not sent`, async (context) => {
    const h = await host(context);
    arrange(h.state);
    await h.start();
    await h.run('snapshot', target);
    await assert.rejects(h.run(operation, { ...target, ...extra }), /could not establish that this control is safe/u);
    assert.deepEqual(h.state.sent, []);
    assert.equal(await h.active(), false);
  });
}

test('eligible input is sent once, after a thumbnail, and audited', async (context) => {
  const h = await host(context);
  await h.start();
  h.state.elements.push(openButton);
  for (const [operation, extra] of [['click', { element: 'row' }], ['click', { element: 'open' }], ['double_click', { element: 'field' }],
    ['type', { element: 'field', text: 'draft' }], ['key', { element: 'field', key: 'end' }]] as const) {
    await h.run('snapshot', target);
    assert.deepEqual(await h.run(operation, { ...target, ...extra }), { status: 'performed' });
  }
  await h.run('focus_app', target);
  assert.deepEqual(h.state.sent, ['click', 'click', 'double_click', 'type', 'key', 'focus']);
  assert.deepEqual((await h.audit())[0], ['focus_app', 'Writer', 'completed', true]);
});

test('input needs a fresh snapshot of an unchanged control', async (context) => {
  const h = await host(context);
  await h.start();
  await assert.rejects(h.run('click', { ...target, element: 'row' }), /target changed/u);
  await h.run('snapshot', target);
  h.state.elements = [field, { ...row, label: 'Second item' }];
  await assert.rejects(h.run('click', { ...target, element: 'row' }), /target changed/u);
  assert.deepEqual(h.state.sent, []);
});

test('no input is sent when its thumbnail cannot be recorded', async (context) => {
  const h = await host(context);
  await h.start();
  await h.run('snapshot', target);
  h.state.failCapture = true;
  await assert.rejects(h.run('click', { ...target, element: 'row' }), /no capture/u);
  assert.deepEqual(h.state.sent, []);
});

test('input that cannot be verified ends control', async (context) => {
  const h = await host(context);
  await h.start();
  await h.run('snapshot', target);
  h.state.failInput = true;
  await assert.rejects(h.run('click', { ...target, element: 'row' }), /unverified/u);
  assert.equal(await h.active(), false);
  assert.deepEqual((await h.audit())[0], ['click', 'Writer', 'unverified', true]);
});

test('drag and every handoff reason go to the person', async (context) => {
  const h = await host(context);
  const reasons = ['submit', 'pay', 'send', 'sign-in', 'password', 'delete', 'system settings', 'CAPTCHA', 'unrecognized control'];
  for (const reason of reasons) {
    await h.start();
    await assert.rejects(h.run('propose_handoff', { ...target, reason }), /Finish this step manually.*stopped/u, reason);
  }
  await h.start();
  await assert.rejects(h.run('drag', { ...target, from: { x: 1, y: 1 }, to: { x: 2, y: 2 } }), /Perform the drag manually/u);
  assert.equal(await h.active(), false);
  assert.deepEqual(h.state.sent, []);
});

test('the clipboard is read only after a one-time approval', async (context) => {
  const h = await host(context);
  await h.start();
  await assert.rejects(h.run('read_clipboard', target), /Clipboard access was declined/u);
  h.flags.clipboard = true;
  assert.deepEqual(await h.run('read_clipboard', target), { text: 'copied words' });
});

test('a protected screen on an intermediate wait poll ends control', async (context) => {
  const h = await host(context);
  await h.start();
  const first = h.state.reads;
  h.state.onRead = () => {
    const read = h.state.reads - first;
    h.state.elements = read === 3 ? [{ ...openButton, label: 'Sign in' }]
      : read >= 4 ? [{ ...row, label: 'Export ready' }] : [row];
  };
  await assert.rejects(h.run('wait_for', { ...target, label: 'Export ready', timeoutMs: 5000 }), /protected screen.*stopped/u);
  assert.equal(h.state.reads - first, 3);
  assert.equal(await h.active(), false);
  assert.deepEqual((await h.audit())[0], ['wait_for', 'Writer', 'handoff', false]);
});

test('a wait that ends on a protected screen hands over', async (context) => {
  const h = await host(context);
  await h.start();
  const first = h.state.reads;
  h.state.onRead = () => { if (h.state.reads - first > 1) h.state.elements = [{ ...row, label: 'Submit' }]; };
  await assert.rejects(h.run('wait_for', { ...target, label: 'Submit', timeoutMs: 5000 }), /protected screen.*stopped/u);
  assert.equal(await h.active(), false);
});

test('one run holds the computer until it ends', async (context) => {
  const h = await host(context);
  await h.start();
  await h.run('snapshot', target, agent('first'));
  await assert.rejects(h.run('snapshot', target, agent('second')), /Another chat is using the computer/u);
  h.computer.endRun('first');
  await h.run('snapshot', target, agent('second'));
});

test('stop, the banner, a disabled plugin, a disabled mode, a changed plugin and five idle minutes end control', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const h = await host(context);
  const ends: [string, () => unknown, string][] = [
    ['command', () => h.run('stop'), 'Computer control stopped.'],
    ['owner', () => h.owner({ type: 'stop' }), 'Computer control stopped.'],
    ['banner', () => h.banner(), 'Computer control stopped.'],
    ['plugin', () => { h.flags.enabled = false; h.computer.refresh(); }, 'The computer-use plugin was disabled.'],
    ['mode', () => { h.flags.mode = false; h.computer.refresh(); }, 'The computer-use plugin was disabled.'],
    ['digest', () => { h.flags.digest = 'other'; h.computer.refresh(); }, 'The computer-use plugin was disabled.'],
    ['idle', () => context.mock.timers.tick(5 * 60_000), 'Computer control stopped after five idle minutes.'],
  ];
  for (const [name, end, notice] of ends) {
    Object.assign(h.flags, { enabled: true, mode: true, digest: 'digest' });
    await h.start();
    if (name === 'idle') {
      context.mock.timers.tick(5 * 60_000 - 1);
      assert.equal(await h.active(), true);
    }
    await end();
    const state = await h.owner({ type: 'state' });
    assert.deepEqual([state.active, state.notice, state.grants], [false, notice, []], name);
  }
});

test('a disabled plugin refuses every operation and audits the refusal', async (context) => {
  const h = await host(context);
  h.flags.enabled = false;
  await assert.rejects(h.run('list_apps'), /Enable the bundled computer-use plugin/u);
  await assert.rejects(h.run('capabilities'), /Enable the bundled computer-use plugin/u);
  assert.deepEqual(await h.audit(), [['list_apps', '', 'refused', false]]);
});

test('selecting a driver through the command needs no card', async (context) => {
  const h = await host(context);
  assert.deepEqual(await h.run('set_provider', { provider: 'eval-computer' }), { provider: 'eval-computer' });
  assert.equal(h.cards.length, 0);
});

test('saved settings and audit rows from earlier versions are still read', async (context) => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE computer_use_audit (id TEXT PRIMARY KEY, at INTEGER NOT NULL, operation TEXT NOT NULL, app TEXT NOT NULL,
    status TEXT NOT NULL, thumbnail TEXT) STRICT;
    CREATE TABLE computer_use_settings (plugin TEXT PRIMARY KEY, provider TEXT NOT NULL) STRICT;
    INSERT INTO computer_use_audit VALUES ('a', 1, 'click', 'Writer', 'completed', 'data:image/png;base64,iVBORw0KGgo=');
    INSERT INTO computer_use_audit VALUES ('b', 2, 'type', 'Writer', 'started', NULL);
    INSERT INTO computer_use_settings VALUES ('computer-use', 'ui-tars');`);
  const h = await host(context, { db, bundledDir: path.resolve(import.meta.dirname, '../../../../../plugins/agent') });
  assert.equal((await h.owner({ type: 'state' })).provider, 'ui-tars');
  assert.deepEqual(await h.audit(), [['type', 'Writer', 'interrupted', false], ['click', 'Writer', 'completed', true]]);
  assert.deepEqual(await h.run('audit'), [
    { at: 2, operation: 'type', app: 'Writer', status: 'interrupted', captured: false },
    { at: 1, operation: 'click', app: 'Writer', status: 'completed', captured: true },
  ]);
});

test('filling a website login locks out other operations and ends control', async (context) => {
  const h = await host(context);
  Object.assign(h.driver, { loginTarget: async () => ({ origin: 'https://site.test', fill: async () => {
    await assert.rejects(h.run('list_apps'), /private website sign-in is in progress/u);
    return { status: 'filled' };
  } }) });
  await h.start();
  const login = await h.computer.loginTarget!({ app: 'editor', window: 'main', passwordElement: 'password' }, 'chat', AbortSignal.timeout(5000));
  assert.deepEqual(await login!.fill({ password: 'test-only' }, AbortSignal.timeout(5000)), { status: 'filled' });
  assert.equal(await h.active(), false);
});

test('an incomplete tree hands over before a screenshot, a focus change or the clipboard', async (context) => {
  const h = await host(context);
  h.flags.clipboard = true;
  h.state.complete = false;
  for (const operation of ['screenshot', 'focus_app', 'read_clipboard']) {
    await h.start();
    await assert.rejects(h.run(operation, target), /snapshot is incomplete.*stopped/u, operation);
    assert.equal(await h.active(), false);
  }
  assert.deepEqual(h.state.sent, []);
});

test('the title of a protected window is hidden', async (context) => {
  const h = await host(context);
  await h.start();
  h.state.title = 'Password reset';
  assert.deepEqual(await h.run('list_windows', { app: 'editor' }), { windows: [{ id: 'main', title: 'Protected window' }] });
});
