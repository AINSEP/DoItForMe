import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { WebContents } from 'electron';
import { bindServiceLifecycle, bindServiceShutdown } from './lifecycle.ts';

test('shutdown stops goal expiration once before either database closes', async () => {
  const order: string[] = [];
  const close = () => {};
  const drain = async () => {};
  const worker = { stop: close, close, drain };
  const resources = {
    stopGoals: () => order.push('goals'), stopTracker: close, closeBackups: drain, drainTasks: drain,
    ready: Promise.resolve({ close }), inventory: worker, mcp: worker, runs: worker, packages: { ready: drain() },
    libraryIpc: worker, schedules: worker, notifications: worker, messaging: worker, incoming: worker,
    phone: worker, learning: worker, browser: worker, audio: worker, logger: { error: assert.fail },
    db: { close: () => order.push('workspace') }, chats: { db: { close: () => order.push('chats') } },
  };
  await bindServiceShutdown(resources as unknown as Parameters<typeof bindServiceShutdown>[0])();
  assert.deepEqual(order, ['goals', 'workspace', 'chats']);
});

test('the quit drain takes ownership before the window closes', async () => {
  const db = new DatabaseSync(':memory:');
  const order: string[] = [];
  const lifecycle = bindServiceLifecycle(async () => {
    order.push('quit recording', 'quit chat');
    db.close();
    order.push('database closed');
  }, () => order.push('window audio'), () => {
    db.prepare('SELECT 1').get();
    order.push('window chat');
    return Promise.resolve();
  }, { closeWindow: async () => { order.push('window recording'); } });
  const contents = {} as WebContents;
  await lifecycle.closeWindow(contents);
  assert.deepEqual(order.splice(0), ['window audio', 'window chat', 'window recording']);

  const quit = lifecycle.close();
  assert.equal(lifecycle.closeWindow(contents), undefined);
  assert.equal(lifecycle.close(), quit);
  await quit;
  await lifecycle.closeWindow(contents);
  assert.deepEqual(order, ['quit recording', 'quit chat', 'database closed']);
});
