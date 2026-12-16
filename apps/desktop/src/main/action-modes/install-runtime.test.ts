import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrowserWindow, Dialog, MessageBoxOptions } from 'electron';
import { CommandRegistry } from '@difm/commands';
import type { CommandCaller, RuntimeStatus } from '@difm/contracts';
import { bindActionModeCommands } from '@difm/extensions/tools';
import { installRuntime } from './wiring.ts';

type Runtimes = Parameters<typeof installRuntime>[1];
type Ports = Parameters<typeof installRuntime>[2];
const parent = { isDestroyed: () => false } as unknown as BrowserWindow;

function runtimes({ supported = true, ready = false }: { supported?: boolean; ready?: boolean } = {}) {
  let installed = 0;
  const status: RuntimeStatus = { supported, installed: ready, installing: false, bytes: 0 };
  const computerRuntime = { status: async () => status, ready: () => ready, install: async () => { installed++; } };
  return { value: { computerRuntime } as unknown as Runtimes, installed: () => installed };
}

function ports(response = 0, window: () => BrowserWindow | undefined = () => parent) {
  const shown: MessageBoxOptions[] = [];
  const dialog = { showMessageBox: async (_window: BrowserWindow, options: MessageBoxOptions) => {
    shown.push(options);
    return { response, checkboxChecked: false };
  } } as unknown as Pick<Dialog, 'showMessageBox'>;
  return { value: { window, dialog, t: (key: string) => key } satisfies Ports, shown };
}

function settings(runtimes: Runtimes, ports: Ports) {
  const registry = new CommandRegistry<CommandCaller>({
    newId: () => 'action-1', now: () => 0, log: () => {},
    approve: async () => assert.fail('action.settings must not ask a person in this test.'),
  });
  bindActionModeCommands<CommandCaller>({
    registry, runLink: () => undefined, enable: async () => undefined,
    modes: {
      runtimePlugin: () => null,
      pluginEnabled: () => true,
      install: (id) => installRuntime(id, runtimes, ports),
      remove: async () => {},
      runtimes: { computerRuntime: { status: () => runtimes.computerRuntime.status() } },
      router: { route: () => null },
      store: { audit: () => ({ entries: [], runs: [] }) },
      toggle: () => {}, setChromeIntegration: () => {}, permit: () => {}, stop: () => {},
      state: () => ({
        enabled: { plugin: false, 'browser-tab': false, computer: false },
        chromeIntegration: { claude: false },
        permissions: { plugin: [], 'browser-tab': [], computer: [] }, active: {},
      }),
    },
  });
  return registry;
}

const agent: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'desktop', turn: 'run-1',
  chatScope: { browserChat: true, externalWritesAllowed: false } };
const owner: CommandCaller = { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'click' };

test('installing a ready or unsupported runtime asks nothing', async () => {
  for (const state of [{ supported: true, ready: true }, { supported: false, ready: false }]) {
    const fake = runtimes(state);
    const { value, shown } = ports(1);
    await installRuntime('computer-use', fake.value, value);
    assert.equal(shown.length, 0);
    assert.equal(fake.installed(), 0);
  }
});

test('an agent install through action.settings is refused before the native prompt', async () => {
  const fake = runtimes();
  const { value, shown } = ports(1);
  await assert.rejects(
    settings(fake.value, value).invoke('action.settings', { action: 'install', id: 'computer-use' }, agent),
    /Manage action mode settings in the app/u,
  );
  assert.equal(shown.length, 0);
  assert.equal(fake.installed(), 0);
});

test('installing from settings asks with the native prompt', async () => {
  const fake = runtimes();
  const { value, shown } = ports(1);
  await settings(fake.value, value).invoke('action.settings', { action: 'install', id: 'computer-use' }, owner);
  assert.equal(shown.length, 1);
  assert.equal(shown[0]?.title, 'Install the computer control runtime?');
  assert.equal(fake.installed(), 1);
});

test('cancelling the native install prompt downloads nothing', async () => {
  const fake = runtimes();
  const { value } = ports(0);
  await installRuntime('computer-use', fake.value, value);
  assert.equal(fake.installed(), 0);
});

test('installing without a window is refused before any prompt', async () => {
  const fake = runtimes();
  const { value, shown } = ports(1, () => undefined);
  await assert.rejects(installRuntime('computer-use', fake.value, value), /Open Do It For Me to install the runtime/u);
  assert.equal(shown.length, 0);
  assert.equal(fake.installed(), 0);
});
