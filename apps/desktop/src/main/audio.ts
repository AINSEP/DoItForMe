import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { z } from 'zod';
import { bindAudioOperations, validateAudioPreferences } from '@difm/messaging-notify';
import { audioCancelled, audioChannels, audioData, audioPreferences, audioRequest, audioVoice, type AudioPreferences, type AudioSettings } from '../contracts/audio.ts';
import { command, userCall, type DesktopRegistry } from './commands/service.ts';
import type { AppValues } from './app-values.ts';
import type { LocalPluginMcp } from './composition/bridges/extensions-adapters.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { PluginSecretRefs } from './composition/bridges/vault-ports.ts';
import type { VaultStatusUse } from './composition/bridges/vault-ports.ts';
import { sqliteTransaction } from './sqlite-client.ts';
import { RequestRefusal } from './composition/diagnostics/catalog.ts';
import { priorFailure } from './composition/diagnostics/dispatcher.ts';

const key = 'audio-preferences';
const target = 'audio-api-key';
const defaults: AudioPreferences = { microphone: null, replies: null, voiceNotes: null, voice: '', speed: 1 };
type Request = z.infer<typeof audioRequest>;
type Save = Extract<Request, { action: 'save' }>;
type Ports = { db: DatabaseSync; values: AppValues; packages: PluginPackages; call: LocalPluginMcp;
  refs: PluginSecretRefs; secrets: VaultStatusUse; changed: () => void };

// The vault has no AbortSignal port. Let its I/O settle, then honor cancellation before using its result or error.
async function finishVaultRead<T>(signal: AbortSignal, read: () => Promise<T>) {
  signal.throwIfAborted();
  try { return await read(); }
  finally { signal.throwIfAborted(); }
}

function bindSettings({ db, values, packages, refs, secrets, changed }: Ports) {
  const preferences = (): AudioPreferences => audioPreferences.safeParse(values.read({ key })).data ?? defaults;
  const providers = (): AudioSettings['providers'] => packages.list().flatMap(({ id, name, enabled, bundled, contributions }) => {
    const audio = bundled ? contributions?.audio : undefined;
    if (!audio) return [];
    return [{ id, name, enabled, kind: audio.kind, transcribe: Boolean(audio.transcribe), synthesize: Boolean(audio.synthesize),
      ...(audio.kind === 'server' ? { credentialLabel: audio.credentialLabel, voices: audio.voices,
        credentialId: refs.get({ pluginId: id, target }) } : {}) }];
  });
  const read = () => ({ preferences: preferences(), providers: providers() });
  const save = async ({ preferences: next, credentials }: Save, signal: AbortSignal) => {
    const savedSecrets = Object.keys(credentials).length
      ? new Set((await finishVaultRead(signal, secrets.list)).map(({ id }) => id)) : new Set<string>();
    signal.throwIfAborted();
    const available = providers();
    validateAudioPreferences({ next, previous: preferences(), available });
    for (const [id, secretId] of Object.entries(credentials)) {
      if (!available.some((provider) => provider.id === id && provider.enabled && provider.credentialLabel)
          || (secretId !== null && !savedSecrets.has(secretId))) throw new Error('Choose a saved vault secret for an enabled provider.');
    }
    sqliteTransaction({ db, work: () => {
      for (const [pluginId, id] of Object.entries(credentials)) refs.set({ pluginId, target, id });
      values.set({ key, value: next });
    } });
    changed();
    return read();
  };
  return { preferences, read, save };
}

async function providerCredential({ id, label, refs, secrets, signal }: {
  id: string; label?: string; refs: PluginSecretRefs; secrets: VaultStatusUse; signal: AbortSignal;
}) {
  if (!label) return;
  const reference = { pluginId: id, target };
  const secretId = refs.get(reference);
  const credential = secretId ? await secrets.resolve({ id: secretId }).catch(() => undefined) : undefined;
  signal.throwIfAborted();
  if (!credential || refs.get(reference) !== secretId) throw new Error('Select a saved vault secret for this provider in Voice settings.');
  return credential;
}

function bindProviderCall({ packages, call, refs, secrets }: Ports) {
  return async ({ id, capability, args, signal }: {
    id: string; capability: 'transcribe' | 'synthesize'; args: Record<string, unknown>; signal: AbortSignal;
  }) => {
    const plugin = packages.get({ id });
    const audio = plugin.contributions?.audio;
    if (!plugin.enabled || !plugin.bundled || audio?.kind !== 'server') throw new Error('Enable the selected voice plugin.');
    const tool = audio[capability];
    if (!tool) throw new Error('Choose a provider that supports this voice operation.');
    const credential = await providerCredential({ id, label: audio.credentialLabel, refs, secrets, signal });
    signal.throwIfAborted();
    try {
      const result = await call({ id, server: audio.server, tool, args, credential, expectedRoot: plugin.root, signal,
        maxResultBytes: 3 * 1024 * 1024, maxResultChars: 3 * 1024 * 1024 });
      signal.throwIfAborted();
      return result;
    } catch (error) {
      signal.throwIfAborted();
      throw new Error('The voice provider could not complete the request. Check its vault secret and connection.', { cause: error });
    }
  };
}

const providerState = z.object({
  id: z.string(), name: z.string(), kind: z.enum(['browser', 'server']), enabled: z.boolean(),
  transcribe: z.boolean(), synthesize: z.boolean(), voices: z.array(audioVoice).optional(),
  credentialLabel: z.string().optional(), credentialId: z.string().nullable().optional(),
});
const settings = z.object({ preferences: audioPreferences, providers: z.array(providerState) });

type AudioIpc = {
  registry: DesktopRegistry;
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
};

const cancel = (target: AbortController) => target.abort(new RequestRefusal('CANCELLED'));

function isCloseCancellation(signal: AbortSignal, error: unknown) {
  return signal.aborted && (error === signal.reason || priorFailure(error)?.error.code === audioCancelled.code);
}

function bindAudioIpc({ ipcMain, assertSender, registry, controller }: AudioIpc & { controller: AbortController }) {
  const windows = new WeakMap<WebContents, AbortController>();
  const windowController = (contents: WebContents) => {
    const current = windows.get(contents);
    if (current) return current;
    const created = new AbortController();
    windows.set(contents, created);
    contents.once('destroyed', () => cancel(created));
    return created;
  };
  const pending = new Set<Promise<unknown>>();
  ipcMain.handle(audioChannels.request, async (event, input: unknown) => {
    if (controller.signal.aborted) return audioCancelled;
    const { sender } = event;
    if (windows.get(sender)?.signal.aborted || sender.isDestroyed()) return audioCancelled;
    assertSender({ event });
    const request = audioRequest.safeParse(input);
    if (!request.success) throw request.error;
    const signal = AbortSignal.any([controller.signal, windowController(sender).signal]);
    const work = registry.invoke('audio.' + request.data.action, request.data, { ...userCall(), signal });
    pending.add(work);
    try { return await work; }
    catch (error) {
      if (isCloseCancellation(signal, error)) return audioCancelled;
      throw error;
    }
    finally { pending.delete(work); }
  });
  return { closeWindow: (contents: WebContents) => cancel(windowController(contents)), drain: () => Promise.allSettled(pending) };
}

export function wireAudio({ ipcMain, assertSender, registry, ...ports }: Ports & AudioIpc) {
  const controller = new AbortController();
  const audio = bindAudioOperations({ settings: bindSettings(ports), invoke: bindProviderCall(ports) });
  const [read, save, transcribe, synthesize] = audioRequest.options;
  const signalFor = (signal?: AbortSignal) =>
    AbortSignal.any([controller.signal, AbortSignal.timeout(30_000), ...(signal ? [signal] : [])]);
  registry.register(command({ id: 'audio.read', description: 'Read the available voice providers and settings.',
    input: read, output: settings, risk: 'read',
    apply: async (request, caller) => {
      const state = settings.parse(await audio.request({ request, signal: signalFor(caller.signal) }));
      if (caller.actor === 'user') return state;
      return { ...state, providers: state.providers.map(({ credentialId: _credentialId, ...provider }) => provider) };
    } }));
  registry.register(command({ id: 'audio.save', description: 'Save voice providers, playback preferences and credential bindings.',
    input: save, output: settings, uiOnly: true, risk: 'secret',
    apply: async (request, caller) => settings.parse(await audio.request({ request, signal: signalFor(caller.signal) })) }));
  registry.register(command({ id: 'audio.transcribe', description: 'Transcribe a recording with the selected microphone provider.',
    input: transcribe, output: z.string(), uiOnly: true, risk: 'read',
    humanStep: { reason: 'os-permission', hint: 'Use the microphone button in chat and grant microphone access if prompted.', assistedBy: 'audio.read' },
    apply: async (request, caller) => z.string().parse(await audio.request({ request, signal: signalFor(caller.signal) })) }));
  registry.register(command({ id: 'audio.synthesize', description: 'Speak a reply with the selected provider.',
    input: synthesize, output: audioData, uiOnly: true, risk: 'read',
    apply: async (request, caller) => audioData.parse(await audio.request({ request, signal: signalFor(caller.signal) })) }));
  registry.register(command({ id: 'audio.transcribeVoiceNote', description: 'Transcribe an incoming paired-channel voice note.',
    input: transcribe.omit({ action: true }), output: z.string(), uiOnly: true, risk: 'read',
    apply: (request, caller) => audio.transcribeNote({ ...request, signal: signalFor(caller.signal) }) }));
  const transcribeNote: typeof audio.transcribeNote = async ({ signal, ...request }) => z.string().parse(
    await registry.invoke('audio.transcribeVoiceNote', request, { ...userCall(), signal }),
  );
  return { ...bindAudioIpc({ ipcMain, assertSender, registry, controller }), noteProvider: audio.noteProvider, transcribeNote,
    stop: () => cancel(controller) };
}
