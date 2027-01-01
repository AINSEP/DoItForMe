import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { CommandRegistry } from '@difm/commands';
import { audioChannels } from '../contracts/audio.ts';
import { createBrowserSender } from '../web-host/browser-sender.ts';
import { wireAudio } from './audio.ts';
import type { CommandCaller } from './commands/service.ts';
import { priorFailure, createDispatcher } from './composition/diagnostics/dispatcher.ts';
import { makeReporter } from './composition/diagnostics/reporter.ts';
import { dispatchIpc } from './composition/transport/dispatch-ipc.ts';
import { assertChatSender } from './composition/transport/sender.ts';

const uri = 'file:///difm/index.html';
const provider = 'speech';
const preferences = { microphone: provider, replies: null, voiceNotes: null, voice: '', speed: 1 };
const transcribe = { action: 'transcribe', provider, audio: { mime: 'audio/webm', base64: 'AQID' } };
const cancelled = { status: 'cancelled', code: 'DIFM_CANCELLED' };

type Ports = Parameters<typeof wireAudio>[0];
type Handler = Parameters<IpcMain['handle']>[1];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

const unexpected = () => assert.fail('Unexpected fixture call');

function fixture({ resolve = async () => 'fixture', list = async () => [], call = async () => ({ text: 'Hello' }),
  read = () => preferences, installed = () => [] }: {
  read?: () => unknown; installed?: () => unknown[];
  resolve?: Ports['secrets']['resolve']; list?: Ports['secrets']['list'];
  call?: (...input: Parameters<Ports['call']>) => ReturnType<Ports['call']>;
} = {}) {
  const incidents: string[] = [];
  const dispatch = createDispatcher(makeReporter({ ports: {}, version: 'test', persist: (row) => incidents.push(row.operation) }));
  const handlers = new Map<string, Handler>();
  const ipcMain = dispatchIpc({ ipcMain: { handle: (channel, handler) => { handlers.set(channel, handler); } }, dispatch });
  const client = createBrowserSender({ url: uri, send: () => {} });
  let current = client.sender;
  let gets = 0;
  const audio = wireAudio({
    registry: new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false, run: dispatch }),
    ipcMain, assertSender: ({ event }) => assertChatSender({ event, ports: { ownContents: () => current, isTrustedFrame: ({ frameUrl }) => frameUrl === uri } }),
    db: undefined as unknown as Ports['db'],
    values: { read, set: unexpected, restore: unexpected, setAll: unexpected },
    packages: { list: installed, get: () => ({ enabled: true, bundled: true, root: '/fixture', contributions: {
      audio: { kind: 'server', server: 'fixture', transcribe: 'transcribe', credentialLabel: 'API key' },
    } }) } as unknown as Ports['packages'],
    refs: { get: () => { gets++; return 'fixture'; }, add: unexpected, set: unexpected, users: unexpected },
    secrets: { resolve, list }, call: Object.assign(call, { scoped: unexpected, refresh: unexpected, close: async () => [[], []] as [void[], void[]] }),
    changed: () => {}, report: ({ operation }) => incidents.push(operation),
  });
  return { audio, client, incidents, refsRead: () => gets, reopen: () => {
    const next = createBrowserSender({ url: uri, send: () => {} });
    current = next.sender;
    return next.event;
  }, request: (input: unknown, event: IpcMainInvokeEvent = client.event) => Promise.resolve(handlers.get(audioChannels.request)!(event, input)) };
}

it('records a vault read failure and still asks for a saved secret', async () => {
  const { request, incidents } = fixture({
    resolve: async () => { throw new Error('The vault file is damaged'); },
    call: async () => assert.fail('Provider must not start without a credential'),
  });
  await assert.rejects(request(transcribe));
  assert.ok(incidents.includes('audio.credential'), incidents.join());
});

for (const shutdown of ['window', 'app'] as const) {
  it(`cancels voice IPC when the vault rejects during ${shutdown} shutdown`, async () => {
    const lookup = deferred<string>();
    const started = deferred<void>();
    const { audio, client, incidents, refsRead, request } = fixture({
      resolve: () => { started.resolve(); return lookup.promise; },
      call: async () => assert.fail('Provider must not start during shutdown'),
    });
    const pending = request(transcribe);
    await started.promise;
    if (shutdown === 'window') audio.closeWindow(client.sender);
    else audio.stop();
    const drained = audio.drain();
    lookup.reject(new Error('The vault is closing'));
    assert.deepEqual(await pending, cancelled);
    await drained;
    assert.equal(refsRead(), 1);
    assert.deepEqual(incidents, []);
    assert.deepEqual(await request(transcribe), cancelled);
  });
}

it('refuses a queued request from destroyed contents before reading native frames', async () => {
  const { client, incidents, request } = fixture();
  client.destroy();
  const event = { ...client.event, get senderFrame(): never { throw new Error('Object has been destroyed'); } };
  assert.deepEqual(await request({ action: 'read' }, event), cancelled);
  assert.deepEqual(incidents, []);
});

it('defaults to an on-device microphone with replies off and keeps saved choices', async () => {
  const onDevice = (enabled: boolean) => () => [{ id: 'browser-speech', name: 'On-device browser speech', enabled, bundled: true,
    contributions: { audio: { kind: 'browser', transcribe: true, synthesize: true } } }];
  const chosen = async (options: Parameters<typeof fixture>[0]) => {
    const { preferences: saved } = await fixture(options).request({ action: 'read' }) as { preferences: typeof preferences };
    return [saved.microphone, saved.replies, saved.voiceNotes];
  };
  const unsaved = () => undefined;
  assert.deepEqual(await chosen({ read: unsaved, installed: onDevice(true) }), ['browser-speech', null, null]);
  assert.deepEqual(await chosen({ read: unsaved, installed: onDevice(false) }), [null, null, null]);
  const spoken = { ...preferences, microphone: null, replies: 'browser-speech' };
  assert.deepEqual(await chosen({ read: () => spoken, installed: onDevice(true) }), [null, 'browser-speech', null]);
  const off = { ...preferences, microphone: null };
  assert.deepEqual(await chosen({ read: () => off, installed: onDevice(true) }), [null, null, null]);
});

it('still reports a live provider failure', async () => {
  const { request, incidents } = fixture({ call: async () => { throw new Error('Provider offline'); } });
  await assert.rejects(request(transcribe), (error: unknown) => priorFailure(error)?.error.code === 'INTERNAL_ERROR');
  assert.deepEqual(incidents, ['audio.transcribe']);
});

it('cancels a settings save if its credential list fails after shutdown starts', async () => {
  const lookup = deferred<Awaited<ReturnType<Ports['secrets']['list']>>>();
  const started = deferred<void>();
  const { audio, request, incidents } = fixture({ list: () => { started.resolve(); return lookup.promise; } });
  const pending = request({ action: 'save', preferences, credentials: { [provider]: randomUUID() } });
  await started.promise;
  audio.stop();
  lookup.reject(new Error('The vault is closing'));
  assert.deepEqual(await pending, cancelled);
  assert.deepEqual(incidents, []);
});

it('aborts an in-flight provider when the sender is destroyed without affecting a reopened window', async () => {
  const entered = deferred<void>();
  let aborted = false;
  let calls = 0;
  const { audio, client, request, reopen, incidents } = fixture({ call: async ({ signal }) => {
    if (calls++ > 0) return { text: 'Hello' };
    assert.ok(signal);
    entered.resolve();
    return new Promise((_, reject) => {
      signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); }, { once: true });
    });
  } });
  const pending = request(transcribe);
  await entered.promise;
  client.destroy();
  assert.deepEqual(await pending, cancelled);
  await audio.drain();
  assert.equal(aborted, true);
  assert.equal(await request(transcribe, reopen()), 'Hello');
  assert.deepEqual(incidents, []);
});
