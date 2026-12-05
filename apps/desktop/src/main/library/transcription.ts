import { workspaceFileGrants } from '../workspace-files.ts';
import type { LibraryItem } from '@difm/library';
import { z } from 'zod';
import { libraryReference, transcriptSource } from '../../contracts/library.ts';
import { pluginId } from '../../contracts/plugins.ts';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { emptyInput } from '../commands/actions.ts';
import type { DesktopLibrary } from '../library-wiring.ts';
import { maxDocumentText } from '../notes/adapters/file-import.ts';
import { requirePluginCredential, type PluginToolCredentials } from '../plugins/invoke-tool.ts';
import type { LocalPluginMcp } from '../plugins/local-mcp.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import type { PluginRecord } from '../plugins/registry.ts';
import { libraryToolFileReference, visibleItem } from './tools.ts';

const transcriptionInput = libraryToolFileReference.extend({ provider: pluginId });
const segment = z.strictObject({ startMs: z.number().int().nonnegative().max(172_800_000),
  endMs: z.number().int().positive().max(172_800_000), text: z.string().trim().min(1).max(4_000) });
const transcript = z.strictObject({ segments: z.array(segment).max(10_000) });
type Input = z.infer<typeof transcriptionInput>;
type Ports = Pick<DesktopLibrary, 'library' | 'files'> & { packages: PluginPackages; call: LocalPluginMcp;
  credentials: PluginToolCredentials;
  fixture?: (signal: AbortSignal) => Promise<unknown>;
};
const fixtureInfo = { id: 'eval-speech', name: 'Eval Speech', maxBytes: 8 * 1024 * 1024,
  origin: 'https://speech.eval.invalid', credentialTarget: 'eval-only', connected: true };

function timestamp(ms: number) {
  const hours = String(Math.floor(ms / 3_600_000)).padStart(2, '0');
  const rest = new Date(ms % 3_600_000).toISOString().slice(14, 23);
  return `${hours}:${rest}`;
}

function toVtt(value: unknown) {
  const parsed = transcript.safeParse(value);
  if (!parsed.success) throw new Error('The speech-to-text provider returned an invalid or oversized transcript.');
  if (!parsed.data.segments.length) return '';
  const cues = parsed.data.segments.toSorted((a, b) => a.startMs - b.startMs).map(({ startMs, endMs, text }) => {
    if (endMs <= startMs) throw new Error('The speech-to-text provider returned invalid timestamps.');
    const payload = text.replace(/\s+/gu, ' ').replace(/\u0000/gu, '').trim();
    if (!payload) throw new Error('The speech-to-text provider returned an empty cue.');
    return `${timestamp(startMs)} --> ${timestamp(endMs)}\n${payload.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}`;
  });
  const vtt = `WEBVTT\n\n${cues.join('\n\n')}\n`;
  if (vtt.length > maxDocumentText) throw new Error('The transcript is too long. Use a shorter recording.');
  return vtt;
}

function availableProvider(plugin: Pick<PluginRecord, 'contributions' | 'enabled' | 'bundled' | 'mcpServers'>) {
  const provider = plugin.contributions?.speechToText;
  if (plugin.enabled && plugin.bundled && provider && plugin.mcpServers.some(({ name, localEntry }) => name === provider.server && localEntry)) return provider;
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

function currentRequest({ packages, library, credentials, fixture }: Ports, { reference, provider: id }: Input, caller: CommandCaller) {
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
  if (!credentialId) throw new Error(`Connect ${plugin.name} in its secure API-key card first.`);
  const revision = JSON.stringify([chatId, item.id, item.sha256, item.name, item.mime, item.size, plugin.digest, credentialId]);
  return { item, chatId, plugin, provider, target, revision };
}

const providerInfo = z.strictObject({
  id: pluginId, name: z.string(), maxBytes: z.number(), origin: z.string(),
  credentialTarget: z.string(), connected: z.boolean(),
});
const transcriptionReply = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('no-speech') }),
  z.strictObject({ status: z.literal('saved'), reference: z.string(), name: z.string(), path: z.string() }),
]);

export function registerTranscriptionCommands({ registry, ...ports }: Ports & { registry: DesktopRegistry }) {
  const { packages, credentials } = ports;
  registry.register(command({ id: 'library.transcriptionProviders', description: 'List enabled speech-to-text plugins, their upload limits and connection status.',
    input: emptyInput, output: z.array(providerInfo), risk: 'read', apply: () => ports.fixture ? [fixtureInfo] : packages.list().flatMap((plugin) => {
      const provider = availableProvider(plugin);
      if (!provider) return [];
      const { id, name } = plugin;
      const { maxBytes, origin, credentialTarget } = provider;
      const connected = Boolean(credentials.pluginRefs.get({ pluginId: id, target: credentialTarget }));
      return [{ id, name, maxBytes, origin, credentialTarget, connected }];
    }) }));
  registry.register(command({ id: 'library.transcribe',
    description: 'Send the selected Library recording to a speech-to-text provider and save a time-coded transcript.',
    input: transcriptionInput, output: transcriptionReply, risk: 'external', requiresRendererApproval: true,
    revision: (data, caller) => currentRequest(ports, data, caller).revision,
    approval: (data, caller) => {
      const { item, plugin, provider } = currentRequest(ports, data, caller);
      return { title: 'Upload recording for transcription?', confirmLabel: 'Upload recording',
        detail: `${item.name} · ${item.size.toLocaleString()} B\n${plugin.name} · ${provider.origin}` };
    },
    approvalDetails: (data, caller) => {
      const { item, plugin, provider } = currentRequest(ports, data, caller);
      return { file: item.name, reference: data.reference, provider: plugin.name, destination: provider.origin, bytes: item.size };
    },
    apply: bindTranscription(ports),
  }));
}

function bindTranscription(ports: Ports) {
  const { library, files, call, credentials } = ports;
  const inFlight = new Set<string>();
  return async (data: Input, caller: CommandCaller) => {
    const signal = caller.signal ?? new AbortController().signal;
    const { item, chatId, revision } = currentRequest(ports, data, caller);
    const key = JSON.stringify([chatId, data.reference]);
    if (inFlight.has(key)) throw new Error('A request for this recording is already in progress in this chat.');
    const validate = () => {
      signal.throwIfAborted();
      if (currentRequest(ports, data, caller).revision !== revision) {
        throw new Error('The recording, provider or its credential changed. Start a new request.');
      }
    };
    inFlight.add(key);
    try {
      const result = ports.fixture ? await ports.fixture(signal) : await callProvider();
      async function callProvider() {
        const { plugin, provider, target } = currentRequest(ports, data, caller);
        if (!target || !('root' in plugin) || !('server' in provider)) throw new Error('Invalid transcription provider.');
        const credential = await requirePluginCredential({ ...credentials, ...target });
        validate();
        return call({ id: plugin.id, server: provider.server, tool: provider.tool, credential, expectedRoot: plugin.root,
        args: { file: files.blobPath(item), name: item.name, mime: item.mime, size: item.size }, signal,
        callTimeoutMs: 180_000, maxResultBytes: 4 * 1024 * 1024, maxResultChars: 900_000 });
      }
      validate();
      const vtt = toVtt(result);
      if (!vtt) return { status: 'no-speech' } as const;
      const name = item.name.replace(/\.[^.]+$/u, '').slice(0, 215) || item.name.slice(0, 215);
      const saved = await library.save({ name: `${name} (transcript).vtt`, source: transcriptSource,
        ...(chatId ? { link: { kind: 'chat', targetId: chatId } } : {}),
        stage: ({ name }) => files.stageBytes({ name, bytes: Buffer.from(vtt) }), validate });
      return { status: 'saved', reference: libraryReference(saved), name: saved.name, path: `#/library/${saved.id}` } as const;
    } finally {
      inFlight.delete(key);
    }
  };
}
