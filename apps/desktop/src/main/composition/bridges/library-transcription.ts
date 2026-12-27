import { readFile } from 'node:fs/promises';
import { createDeepgramTranscriptionProvider } from '@jini-ai/voice/providers/deepgram';
import { workspaceFileGrants } from '../../workspace-files.ts';
import { CommandRefusal } from '@difm/commands';
import type { LibraryItem } from '@difm/library-media';
import type { CommandCaller, DesktopRegistry } from '../../commands/service.ts';
import type { DesktopLibrary } from './library-resources.ts';
import { maxDocumentText } from '@difm/notes-office';
import { requirePluginCredential, type PluginToolCredentials } from '@difm/extensions/tools';
import type { PluginPackages, PluginRecord } from './extensions-adapters.ts';
import { transcriptionCommands, visibleItem, type TranscriptionInput } from '@difm/library-media/tools';

type Ports = Pick<DesktopLibrary, 'library' | 'files'> & { packages: PluginPackages;
  credentials: PluginToolCredentials; fetch?: typeof globalThis.fetch;
  fixture?: (signal: AbortSignal) => Promise<unknown>;
  locale: () => string;
};
const fixtureInfo = { id: 'eval-speech', name: 'Eval Speech', maxBytes: 8 * 1024 * 1024,
  origin: 'https://speech.eval.invalid', credentialTarget: 'eval-only', connected: true };

function availableProvider(plugin: Pick<PluginRecord, 'contributions' | 'enabled' | 'bundled'>) {
  if (plugin.enabled && plugin.bundled) return plugin.contributions?.speechToText;
}

function assertMedia({ mime, size }: LibraryItem, maxBytes: number) {
  if (!/^(?:audio|video)\//u.test(mime)) throw new Error('Choose an audio or video file from the Library.');
  if (size < 1 || size > maxBytes) throw new Error(`Choose a nonempty recording up to ${Math.floor(maxBytes / 1024 ** 2)} MiB.`);
}

function selectedRecording(library: Ports['library'], reference: string, caller: CommandCaller) {
  const scope = caller.chatScope;
  if (caller.actor === 'agent' && (!scope?.libraryChatId || !scope.documentRefs?.includes(reference))) {
    throw new Error('Include the Library recording reference or attach the recording in the current message.');
  }
  const chatId = scope?.libraryChatId;
  const item = chatId ? visibleItem({ library, chatId, reference, approved: workspaceFileGrants(scope) })
    : library.get({ id: reference.slice(4) });
  if (!item) throw new Error('This Library item is unavailable.');
  return { item, chatId };
}

function currentRequest({ packages, library, credentials, fixture }: Ports, { reference, provider: id }: TranscriptionInput, caller: CommandCaller) {
  const { item, chatId } = selectedRecording(library, reference, caller);
  if (fixture) {
    if (id !== fixtureInfo.id) throw new Error('Only the fake transcription provider is available in this profile.');
    assertMedia(item, fixtureInfo.maxBytes);
    return { item, chatId, plugin: fixtureInfo, provider: fixtureInfo, target: undefined,
      revision: JSON.stringify([chatId, item.id, item.sha256, item.name, item.mime, item.size, id]) };
  }
  const plugin = packages.get({ id });
  const provider = availableProvider(plugin);
  if (!provider) throw new Error('Enable a bundled speech-to-text provider in Agent Plugins.');
  assertMedia(item, provider.maxBytes);
  const target = { pluginId: id, target: provider.credentialTarget };
  const credentialId = credentials.pluginRefs.get(target);
  if (!credentialId) throw new CommandRefusal('HUMAN_REQUIRED');
  const revision = JSON.stringify([chatId, item.id, item.sha256, item.name, item.mime, item.size, plugin.digest, credentialId]);
  return { item, chatId, plugin, provider, target, revision };
}

function listProviders({ packages, credentials, fixture }: Ports) {
  return fixture ? [fixtureInfo] : packages.list().flatMap((plugin) => {
    const provider = availableProvider(plugin);
    if (!provider) return [];
    const { id, name } = plugin;
    const { maxBytes, origin, credentialTarget } = provider;
    const connected = Boolean(credentials.pluginRefs.get({ pluginId: id, target: credentialTarget }));
    return [{ id, name, maxBytes, origin, credentialTarget, connected }];
  });
}

// The host's long-standing limit on a transcript it will save.
const maxTranscriptChars = 900_000;

const describeFailure = (error: unknown, message: string) => new Error(message, { cause: error });

// Jini takes the transport from the host, so a connection failure gets the host's words.
function reach(fetch: typeof globalThis.fetch): typeof globalThis.fetch {
  return (input, init) => fetch(input, init).catch((error: unknown) => {
    throw describeFailure(error, init?.signal?.aborted ? 'The transcription was cancelled or timed out.' : 'Could not reach the transcription service.');
  });
}

export async function transcribeRecording({ path, item, credential, signal, fetch = globalThis.fetch }: {
  path: string; item: Pick<LibraryItem, 'id' | 'mime' | 'size'>; credential: string; signal: AbortSignal; fetch?: typeof globalThis.fetch;
}) {
  const unavailable = 'The Library recording is unavailable or has changed.';
  const bytes = await readFile(path).catch((error: unknown) => { throw describeFailure(error, unavailable); });
  if (bytes.length !== item.size) throw new Error(unavailable);
  const provider = createDeepgramTranscriptionProvider({ resolveToken: async () => credential, fetch: reach(fetch) });
  const result = await provider.transcribe({ bytes, mimeType: item.mime, connectionRef: item.id, signal });
  if (JSON.stringify(result).length > maxTranscriptChars) throw new Error('The transcript response is too large.');
  return result;
}

// Turning the plugin off, or changing the key or the recording, stops an upload already on its way.
export async function whileValid<T>({ signal, validate }: { signal: AbortSignal; validate: () => void }, run: (signal: AbortSignal) => Promise<T>) {
  const stale = new AbortController();
  const watch = setInterval(() => {
    try { validate(); }
    catch (error) { stale.abort(error); }
  }, 250);
  try { return await run(AbortSignal.any([signal, stale.signal])); }
  finally { clearInterval(watch); }
}

function bindUpload(ports: Ports, data: TranscriptionInput, caller: CommandCaller) {
  return async ({ signal, validate }: { signal: AbortSignal; validate: () => void }) => {
    if (ports.fixture) return ports.fixture(signal);
    const { credentials, files, fetch } = ports;
    const { item, target } = currentRequest(ports, data, caller);
    if (!target) throw new Error('Invalid transcription provider.');
    const credential = await requirePluginCredential({ ...credentials, ...target });
    validate();
    return whileValid({ signal, validate }, (live) => transcribeRecording({ path: files.blobPath(item), item, credential, signal: live, fetch }));
  };
}

export function registerTranscriptionCommands({ registry, ...ports }: Ports & { registry: DesktopRegistry }) {
  for (const definition of transcriptionCommands<CommandCaller>({
    ...ports, maxDocumentText, providers: () => listProviders(ports),
    request: (data, caller) => ({ ...currentRequest(ports, data, caller), upload: bindUpload(ports, data, caller) }),
  })) registry.register(definition);
}
