import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { z } from 'zod';
import { MAX_CHAT_PROMPT_LENGTH } from '../contracts/bridge.ts';
import { audioChannels, audioData, audioPreferences, audioRequest, audioVoice, pluginAudioData, type AudioData, type AudioPreferences, type AudioSettings } from '../contracts/audio.ts';
import { command, userCall, type DesktopRegistry } from './commands/service.ts';
import type { AppValues } from './app-values.ts';
import type { LocalPluginMcp } from './plugins/local-mcp.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { PluginSecretRefs } from './composition/bridges/vault-ports.ts';
import type { VaultStatusUse } from './composition/bridges/vault-ports.ts';
import { sqliteTransaction } from './sqlite-client.ts';
import { RequestRefusal } from './composition/diagnostics/catalog.ts';
import { priorFailure } from './composition/diagnostics/dispatcher.ts';

const key = 'audio-preferences';
const target = 'audio-api-key';
const defaults: AudioPreferences = { microphone: null, replies: null, voiceNotes: null, voice: '', speed: 1 };
const transcript = z.object({ text: z.string().trim().min(1).max(MAX_CHAT_PROMPT_LENGTH) });
type Request = z.infer<typeof audioRequest>;
type Save = Extract<Request, { action: 'save' }>;
type Ports = { db: DatabaseSync; values: AppValues; packages: PluginPackages; call: LocalPluginMcp;
  refs: PluginSecretRefs; secrets: VaultStatusUse; changed: () => void };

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
    const savedSecrets = Object.keys(credentials).length ? new Set((await secrets.list()).map(({ id }) => id)) : new Set<string>();
    signal.throwIfAborted();
    const available = providers();
    validatePreferences({ next, previous: preferences(), available });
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

function validatePreferences({ next, previous, available }: {
  next: AudioPreferences; previous: AudioPreferences; available: AudioSettings['providers'];
}) {
  const fields = [['microphone', 'transcribe'], ['voiceNotes', 'transcribe'], ['replies', 'synthesize']] as const;
  for (const [field, capability] of fields) {
    const id = next[field];
    if (id !== null && id !== previous[field] && !available.some((provider) =>
      provider.id === id && provider.enabled && provider[capability] && (field !== 'voiceNotes' || provider.kind === 'server'))) {
      throw new Error('Choose an enabled voice provider.');
    }
  }
}

async function providerCredential({ id, label, refs, secrets }: {
  id: string; label?: string; refs: PluginSecretRefs; secrets: VaultStatusUse;
}) {
  if (!label) return;
  const reference = { pluginId: id, target };
  const secretId = refs.get(reference);
  const credential = secretId ? await secrets.resolve({ id: secretId }).catch(() => undefined) : undefined;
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
    const credential = await providerCredential({ id, label: audio.credentialLabel, refs, secrets });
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

function bindOperations({ settings, invoke }: { settings: ReturnType<typeof bindSettings>; invoke: ReturnType<typeof bindProviderCall> }) {
  const transcribe = async ({ provider, audio, signal }: { provider: string; audio: AudioData; signal: AbortSignal }) => {
    const result = await invoke({ id: provider, capability: 'transcribe', args: { audio }, signal });
    const parsed = transcript.safeParse(result);
    if (!parsed.success) throw new Error('The provider returned no usable transcript.');
    return parsed.data.text;
  };
  return {
    noteProvider: () => settings.preferences().voiceNotes,
    transcribeNote: async ({ provider, audio, signal }: { provider: string; audio: AudioData; signal: AbortSignal }) => {
      if (settings.preferences().voiceNotes !== provider) throw new Error('The voice-note provider changed.');
      const text = await transcribe({ provider, audio, signal });
      if (settings.preferences().voiceNotes !== provider) throw new Error('The voice-note provider changed.');
      return text;
    },
    request: async ({ request, signal }: { request: Request; signal: AbortSignal }) => {
      if (request.action === 'read') return settings.read();
      if (request.action === 'save') return settings.save(request, signal);
      const { microphone, replies, voice, speed } = settings.preferences();
      if (request.action === 'transcribe' && microphone === request.provider) return transcribe({ ...request, signal });
      if (request.action === 'synthesize' && replies === request.provider) {
        const result = await invoke({ id: request.provider, capability: 'synthesize', args: { text: request.text, voice, speed }, signal });
        const parsed = pluginAudioData.safeParse(result);
        if (!parsed.success) throw new Error('The provider returned no playable audio.');
        return parsed.data;
      }
      throw new Error('The selected voice provider changed.');
    },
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

function bindAudioIpc({ ipcMain, assertSender, registry, controller }: AudioIpc & { controller: AbortController }) {
  const windows = new WeakMap<WebContents, AbortController>();
  const windowController = (contents: WebContents) => {
    const current = windows.get(contents);
    if (current) return current;
    const created = new AbortController();
    windows.set(contents, created);
    return created;
  };
  const pending = new Set<Promise<unknown>>();
  ipcMain.handle(audioChannels.request, async (event, input: unknown) => {
    const windowSignal = windows.get(event.sender)?.signal;
    if (controller.signal.aborted || windowSignal?.aborted) return null;
    assertSender({ event });
    const request = audioRequest.safeParse(input);
    if (!request.success) throw request.error;
    const signal = AbortSignal.any([controller.signal, windowController(event.sender).signal]);
    const work = registry.invoke('audio.' + request.data.action, request.data, { ...userCall(), signal });
    pending.add(work);
    try { return await work; }
    catch (error) {
      if (signal.aborted && priorFailure(error)?.error.code === 'DIFM_CANCELLED') return null;
      throw error;
    }
    finally { pending.delete(work); }
  });
  return { closeWindow: (contents: WebContents) => cancel(windowController(contents)), drain: () => Promise.allSettled(pending) };
}

export function wireAudio({ ipcMain, assertSender, registry, ...ports }: Ports & AudioIpc) {
  const controller = new AbortController();
  const audio = bindOperations({ settings: bindSettings(ports), invoke: bindProviderCall(ports) });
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
