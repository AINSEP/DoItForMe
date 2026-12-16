import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrowserWindow, Dialog, MessageBoxOptions } from 'electron';
import type { RuntimeStatus } from '@difm/contracts';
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

test('installing a ready or unsupported runtime asks nothing', async () => {
  for (const state of [{ supported: true, ready: true }, { supported: false, ready: false }]) {
    const fake = runtimes(state);
    const { value, shown } = ports(1);
    await installRuntime('computer-use', fake.value, value);
    assert.equal(shown.length, 0);
    assert.equal(fake.installed(), 0);
  }
});

test('installing the runtime asks with the native prompt because settings runs outside chat', async () => {
  const fake = runtimes();
  const { value, shown } = ports(1);
  await installRuntime('computer-use', fake.value, value);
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
