import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import type { ChatFailureReporter } from '@difm/contracts';
import { z } from 'zod';
import { bindAudioOperations, validateAudioPreferences } from '@difm/messaging-notify';
import { audioCancelled, audioChannels, audioData, audioPreferences, audioRequest, audioVoice, type AudioPreferences, type AudioSettings } from '../contracts/audio.ts';
import { command, userCall, type DesktopRegistry } from './commands/service.ts';
import type { AppValues } from './app-values.ts';
import type { LocalPluginMcp, PluginPackages } from './composition/bridges/extensions-adapters.ts';
import type { PluginSecretRefs } from './composition/bridges/vault-ports.ts';
import type { VaultStatusUse } from './composition/bridges/vault-ports.ts';
import { sqliteTransaction } from './sqlite-client.ts';
import { RequestRefusal } from './composition/diagnostics/catalog.ts';
import { priorFailure } from './composition/diagnostics/dispatcher.ts';

const key = 'audio-preferences';
const target = 'audio-api-key';
const defaults: AudioPreferences = { microphone: null, replies: null, voiceNotes: null, voice: '', speed: 1 };
// Free, and audio stays on this computer. Only this one is ever on without being chosen.
const onDevice = 'browser-speech';
type Request = z.infer<typeof audioRequest>;
type Save = Extract<Request, { action: 'save' }>;
type Ports = { db: DatabaseSync; values: AppValues; packages: PluginPackages; call: LocalPluginMcp;
  refs: PluginSecretRefs; secrets: VaultStatusUse; changed: () => void; report?: ChatFailureReporter };

// The vault has no AbortSignal port. Let its I/O settle, then honor cancellation before using its result or error.
async function finishVaultRead<T>(signal: AbortSignal, read: () => Promise<T>) {
  signal.throwIfAborted();
  try { return await read(); }
  finally { signal.throwIfAborted(); }
}

function bindSettings({ db, values, packages, refs, secrets, changed }: Ports) {
  // A saved choice wins, Off included. Without one, talking and Play reply work on this computer.
  const unsaved = (): AudioPreferences => {
    const on = providers().some(({ id, enabled }) => id === onDevice && enabled) ? onDevice : null;
    return { ...defaults, microphone: on, replies: on };
  };
  const preferences = (): AudioPreferences => audioPreferences.safeParse(values.read({ key })).data ?? unsaved();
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

async function providerCredential({ id, label, refs, secrets, signal, report }: {
  id: string; label?: string; refs: PluginSecretRefs; secrets: VaultStatusUse; signal: AbortSignal; report?: ChatFailureReporter;
}) {
  if (!label) return;
  const reference = { pluginId: id, target };
  const secretId = refs.get(reference);
  // The person only sees "select a secret", so a vault that cannot read the selected one is recorded.
  const credential = secretId ? await secrets.resolve({ id: secretId }).catch((error: unknown) => {
    if (!signal.aborted) report?.({ operation: 'audio.credential', error });
    return undefined;
  }) : undefined;
  signal.throwIfAborted();
  if (!credential || refs.get(reference) !== secretId) throw new Error('Select a saved vault secret for this provider in Voice settings.');
  return credential;
}

function bindProviderCall({ packages, call, refs, secrets, report }: Ports) {
  return async ({ id, capability, args, signal }: {
    id: string; capability: 'transcribe' | 'synthesize'; args: Record<string, unknown>; signal: AbortSignal;
  }) => {
    const plugin = packages.get({ id });
    const audio = plugin.contributions?.audio;
    if (!plugin.enabled || !plugin.bundled || audio?.kind !== 'server') throw new Error('Enable the selected voice plugin.');
    const tool = audio[capability];
    if (!tool) throw new Error('Choose a provider that supports this voice operation.');
    const credential = await providerCredential({ id, label: audio.credentialLabel, refs, secrets, signal, report });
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
  registry.register(command({ id: 'audio.read', description: 'Read the configured voice providers and audio playback/recording preferences.\nUse when: checking which voice transcription or speech-synthesis providers are enabled, what voices exist, or current speed/microphone/reply settings.\nDon\'t use when: changing audio settings (use audio.save from the UI) or transcribing a recording (use audio.transcribe).\nArguments: pass `{ action: "read" }`.\nReturns: `{ preferences: { microphone, replies, voiceNotes, voice, speed }, providers: [{ id, name, kind, enabled, transcribe, synthesize, voices?, credentialLabel?, credentialId? }] }` (`credentialId` is omitted for agent callers).\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if action is not "read"; RequestRefusal(\'CANCELLED\') or timeout abort after 30s.\nKeywords: voice settings, audio providers, speech preferences. Example requests: "which voice providers are enabled?"; "check my current voice and playback speed settings".',
    input: read, output: settings, risk: 'read',
    apply: async (request, caller) => {
      const state = settings.parse(await audio.request({ request, signal: signalFor(caller.signal) }));
      if (caller.actor === 'user') return state;
      return { ...state, providers: state.providers.map(({ credentialId: _credentialId, ...provider }) => provider) };
    } }));
  registry.register(command({ id: 'audio.save', description: 'Save voice provider selections, playback preferences, and vault credential bindings.\nUse when: the user saves Voice settings in the desktop settings UI.\nDon\'t use when: reading current settings from chat — use audio.read instead (this command is uiOnly).\nArguments: `{ action: "save", preferences, credentials }` mapping provider IDs to saved vault secret IDs or null.\nReturns: the updated `{ preferences, providers }` settings object.\nSide effects: writes audio preferences and plugin secret references in a SQLite transaction; does not alter vault secret values.\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid schema, Error if a selected provider is not enabled or secretId is not a saved vault secret, CommandRefusal(\'BUSY\') during undo.\nKeywords: save voice settings, set microphone provider, bind voice api key. Example requests: "save my voice provider preferences"; "set the vault secret for my speech provider".',
    input: save, output: settings, uiOnly: true, risk: 'secret',
    apply: async (request, caller) => settings.parse(await audio.request({ request, signal: signalFor(caller.signal) })) }));
  registry.register(command({ id: 'audio.transcribe', description: 'Transcribe a microphone audio recording using the selected voice provider.\nUse when: the user records audio with the chat microphone button and the renderer sends it for transcription.\nDon\'t use when: checking voice provider availability from chat (use audio.read) or transcribing an incoming paired-channel voice note (use audio.transcribeVoiceNote); this command is uiOnly.\nArguments: `{ action: "transcribe", ... }` audio recording payload matching audioRequest\'s transcribe branch.\nReturns: the transcribed text string.\nSide effects: none locally (read-only; may call the configured server voice provider, humanStep "os-permission").\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid audio payload, Error if provider is disabled, unsupported, missing vault secret, or provider call fails.\nKeywords: transcribe microphone, voice to text, speech recognition. Example requests: "transcribe my microphone recording"; "convert my voice message to text".',
    input: transcribe, output: z.string(), uiOnly: true, risk: 'read',
    humanStep: { reason: 'os-permission', hint: 'Use the microphone button in chat and grant microphone access if prompted.', assistedBy: 'audio.read' },
    apply: async (request, caller) => z.string().parse(await audio.request({ request, signal: signalFor(caller.signal) })) }));
  registry.register(command({ id: 'audio.synthesize', description: 'Synthesize spoken audio for a reply using the selected voice provider.\nUse when: the renderer plays back a chat reply as speech.\nDon\'t use when: reading voice provider settings from chat (use audio.read) or transcribing speech to text (use audio.transcribe); this command is uiOnly.\nArguments: `{ action: "synthesize", ... }` text/voice synthesis payload matching audioRequest\'s synthesize branch.\nReturns: audioData object containing synthesized audio bytes/metadata.\nSide effects: none locally (read-only; may invoke the configured server voice provider).\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid input, Error if provider is disabled, lacks synthesis support, lacks a vault secret, or fails.\nKeywords: text to speech, speak reply, synthesize voice. Example requests: "read this reply out loud"; "generate spoken audio for this message".',
    input: synthesize, output: audioData, uiOnly: true, risk: 'read',
    apply: async (request, caller) => audioData.parse(await audio.request({ request, signal: signalFor(caller.signal) })) }));
  registry.register(command({ id: 'audio.transcribeVoiceNote', description: 'Transcribe an incoming paired-channel voice note using the configured voice-notes provider.\nUse when: the desktop host processes a voice note received over a paired messaging channel.\nDon\'t use when: transcribing a live chat microphone recording (use audio.transcribe) or checking audio settings from chat (use audio.read); this command is uiOnly.\nArguments: transcribe audio payload (without the `action` field).\nReturns: the transcribed text string.\nSide effects: none locally (read-only; invokes the configured voice-notes provider).\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid payload, Error if the voice-notes provider is disabled, missing a vault secret, or fails.\nKeywords: transcribe voice note, incoming audio message, voice note text. Example requests: "transcribe this incoming voice note"; "turn the paired channel audio message into text".',
    input: transcribe.omit({ action: true }), output: z.string(), uiOnly: true, risk: 'read',
    apply: (request, caller) => audio.transcribeNote({ ...request, signal: signalFor(caller.signal) }) }));
  const transcribeNote: typeof audio.transcribeNote = async ({ signal, ...request }) => z.string().parse(
    await registry.invoke('audio.transcribeVoiceNote', request, { ...userCall(), signal }),
  );
  return { ...bindAudioIpc({ ipcMain, assertSender, registry, controller }), noteProvider: audio.noteProvider, transcribeNote,
    stop: () => cancel(controller) };
}
