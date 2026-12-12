import assert from 'node:assert/strict';
import test from 'node:test';
import { bindServiceShutdown } from './lifecycle.ts';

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
