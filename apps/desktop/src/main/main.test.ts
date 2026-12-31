import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { LIBRARY_CHANNELS } from '../contracts/library.ts';
import { taskExecutionChannel } from '../contracts/task-execution.ts';
import { TASK_CHANNELS } from '../contracts/tasks.ts';
import { PLUGIN_CHANNELS } from '../contracts/plugins.ts';
import { APP_DATA_CHANNELS } from '../contracts/app-data.ts';
import { SECRET_CHANNELS } from '../contracts/secrets.ts';
import { MCP_CHANNELS } from '../contracts/external-mcp.ts';
import { APP_VERSION_CHANNEL, BRIDGE_GLOBAL, CHAT_CHANNELS } from '../contracts/bridge.ts';
import { SPEECH_BRIDGE } from '../contracts/speech.ts';
import { scheduleChangedChannel, scheduleChannel } from '../contracts/schedules.ts';
import { registerAppVersionIpc } from './app-version-ipc.ts';
import { isTrustedFrameUrl, resolveRendererTarget } from './renderer-target.ts';

const indexFile = path.resolve('dist', 'renderer', 'index.html');

describe('resolveRendererTarget', () => {
  it('loads the built file when packaged, even if a dev URL is set', () => {
    assert.deepEqual(resolveRendererTarget({ isPackaged: true, devUrl: 'http://127.0.0.1:5176/', indexFile }), { kind: 'file', file: indexFile });
  });
  it('uses a loopback dev URL in an unpackaged run', () => {
    assert.deepEqual(resolveRendererTarget({ isPackaged: false, devUrl: 'http://127.0.0.1:5176/', indexFile }), { kind: 'url', url: 'http://127.0.0.1:5176/' });
  });
  it('refuses a non-loopback dev URL', () => {
    assert.throws(() => resolveRendererTarget({ isPackaged: false, devUrl: 'https://example.com/', indexFile }), /loopback/);
  });
});

describe('isTrustedFrameUrl', () => {
  const fileTarget = { kind: 'file', file: indexFile } as const;
  it('accepts the shell page on any hash route and rejects other pages', () => {
    assert.equal(isTrustedFrameUrl({ target: fileTarget, frameUrl: `${pathToFileURL(indexFile).href}#/skills` }), true);
    assert.equal(isTrustedFrameUrl({ target: fileTarget, frameUrl: pathToFileURL(path.resolve('other.html')).href }), false);
    assert.equal(isTrustedFrameUrl({ target: fileTarget, frameUrl: 'https://example.com/' }), false);
  });
  it('matches the dev server by origin', () => {
    const urlTarget = { kind: 'url', url: 'http://127.0.0.1:5176/' } as const;
    assert.equal(isTrustedFrameUrl({ target: urlTarget, frameUrl: 'http://127.0.0.1:5176/#/chat' }), true);
    assert.equal(isTrustedFrameUrl({ target: urlTarget, frameUrl: 'http://127.0.0.1:9999/' }), false);
  });
});

describe('registerAppVersionIpc', () => {
  type Handler = (event: unknown) => unknown;
  const register = () => {
    const handlers = new Map<string, Handler>();
    registerAppVersionIpc({
      ipcMain: { handle: (channel: string, handler: Handler) => { handlers.set(channel, handler); } } as never,
      app: { getVersion: () => '1.2.3' },
      isTrustedFrame: ({ frameUrl }) => frameUrl === 'file:///ok',
    });
    const handler = handlers.get(APP_VERSION_CHANNEL);
    assert.ok(handler);
    return handler;
  };
  it('answers our own main frame', () => {
    assert.equal(register()({ senderFrame: { url: 'file:///ok', parent: null } }), '1.2.3');
  });
  it('rejects subframes and foreign pages', () => {
    const handler = register();
    assert.throws(() => handler({ senderFrame: { url: 'file:///ok', parent: {} } }), /untrusted/);
    assert.throws(() => handler({ senderFrame: { url: 'https://example.com/', parent: null } }), /untrusted/);
  });
});

describe('preload bridge contract', () => {
  it('uses the same channel and global as src/contracts/bridge.ts', () => {
    const preload = fs.readFileSync(path.join(import.meta.dirname, '..', 'preload', 'preload.cts'), 'utf8');
    const channels = [CHAT_CHANNELS, MCP_CHANNELS, APP_DATA_CHANNELS, PLUGIN_CHANNELS, TASK_CHANNELS, SECRET_CHANNELS, LIBRARY_CHANNELS];
    for (const channel of [APP_VERSION_CHANNEL, taskExecutionChannel, scheduleChannel, scheduleChangedChannel, ...channels.flatMap((group) => Object.values(group))]) {
      assert.ok(preload.includes(`'${channel}'`), `channel literal drifted for ${channel}`);
    }
    assert.ok(preload.includes(`exposeInMainWorld('${BRIDGE_GLOBAL}'`), 'global name drifted');
    assert.ok(preload.includes(`globalName: '${SPEECH_BRIDGE.globalName}', channelNamespace: '${SPEECH_BRIDGE.channelNamespace}'`), 'speech bridge drifted');
  });
});
