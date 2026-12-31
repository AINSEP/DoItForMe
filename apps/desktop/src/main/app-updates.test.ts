import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { CommandRegistry } from '@difm/commands';
import { defaultUpdateTiming } from '@jini-ai/desktop-host/electron/updates';
import { desktopUpdates, registerUpdateCommands } from './app-updates.ts';
import { userCall, type CommandCaller } from './commands/service.ts';

function fixture(t: TestContext, platform: NodeJS.Platform, isPackaged = true) {
  const userData = mkdtempSync(join(tmpdir(), 'updates-'));
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const native = Object.assign(new EventEmitter(), {
    autoInstallOnAppQuit: true, autoDownload: false, autoRunAppAfterInstall: false,
    checkForUpdates: t.mock.fn(async () => { native.emit('checking-for-update'); return null; }),
    quitAndInstall: t.mock.fn(),
  });
  const loadNativeUpdater = t.mock.fn(async () => native);
  const quit = t.mock.fn((_afterDrain: () => boolean) => {});
  const updates = desktopUpdates({ userData, platform, isPackaged, windowsStore: false,
    quitIdle: () => true, quit, changed: () => {}, loadNativeUpdater });
  t.after(() => { updates.willQuit(); rmSync(userData, { recursive: true }); });
  const approve = t.mock.fn(async () => true);
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve });
  registerUpdateCommands(registry, updates);
  updates.start();
  const invoke = (id: string, caller = userCall()) => registry.invoke(id, {}, caller);
  return { native, quit, approve, loadNativeUpdater, invoke, state: () => invoke('app.updateState') };
}

it('never loads a native updater in development', async (t) => {
  const { loadNativeUpdater, state, invoke } = fixture(t, 'darwin', false);
  await setImmediate();
  assert.equal(loadNativeUpdater.mock.callCount(), 0);
  assert.deepEqual(await state(), { status: 'unavailable', version: null });
  assert.deepEqual(await invoke('app.installUpdate'), { requested: false });
});

for (const platform of ['win32', 'darwin'] as const) {
  it(platform + ' checks automatically and waits for an explicit restart and drain', async (t) => {
    const { native, quit, invoke, state } = fixture(t, platform);
    await setImmediate();
    t.mock.timers.tick(defaultUpdateTiming.firstCheckDelayMs);
    assert.equal(native.checkForUpdates.mock.callCount(), 1);
    assert.equal(native.autoDownload, true);
    assert.deepEqual(await state(), { status: 'checking', version: null });
    native.emit('error', new Error('offline'));
    assert.deepEqual(await state(), { status: 'error', version: null });
    const version = '2.1.0';
    native.emit('update-available', { version });
    assert.deepEqual(await state(), { status: 'downloading', version });
    assert.deepEqual(await invoke('app.installUpdate'), { requested: false });
    native.emit('update-downloaded', { version });
    await setImmediate();
    assert.deepEqual(await state(), { status: 'ready', version });
    assert.equal(native.autoInstallOnAppQuit, false);
    assert.equal(quit.mock.callCount(), 0);
    assert.deepEqual(await invoke('app.installUpdate'), { requested: true });
    assert.equal(native.quitAndInstall.mock.callCount(), 0);
    assert.equal(quit.mock.calls[0]!.arguments[0](), true);
    assert.deepEqual(native.quitAndInstall.mock.calls.map(call => call.arguments), [[true, true]]);
  });
}

it('uses the same install command without an approval card for an assistant request', async (t) => {
  const { native, approve, invoke, quit } = fixture(t, 'darwin');
  await setImmediate();
  native.emit('update-downloaded', { version: '2.1.0' });
  await setImmediate();
  const agent: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: randomUUID(), turn: randomUUID() };
  assert.deepEqual(await invoke('app.installUpdate', agent), { requested: true });
  assert.equal(approve.mock.callCount(), 0);
  assert.equal(quit.mock.callCount(), 1);
});
