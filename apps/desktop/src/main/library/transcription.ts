import type { LibraryItem } from '@difm/library';
import { ToolInputError, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { libraryReference, transcriptSource } from '../../contracts/library.ts';
import { pluginId } from '../../contracts/plugins.ts';
import type { ScopeLookup } from '../action-items/source.ts';
import type { bindDesktopConfirmation } from '../external-mcp-confirmation.ts';
import type { DesktopLibrary } from '../library-wiring.ts';
import { maxDocumentText } from '../notes/adapters/file-import.ts';
import { requirePluginCredential, type PluginToolCredentials } from '../plugins/invoke-tool.ts';
import type { LocalPluginMcp } from '../plugins/local-mcp.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { libraryToolFileReference, visibleItem } from './tools.ts';

const input = libraryToolFileReference.extend({ provider: pluginId });
const segment = z.strictObject({ startMs: z.number().int().nonnegative().max(172_800_000),
  endMs: z.number().int().positive().max(172_800_000), text: z.string().trim().min(1).max(4_000) });
const transcript = z.strictObject({ segments: z.array(segment).max(10_000) });
type Input = z.infer<typeof input>;
type Ports = Pick<DesktopLibrary, 'library' | 'files'> & { packages: PluginPackages; call: LocalPluginMcp;
  credentials: PluginToolCredentials; confirm: ReturnType<typeof bindDesktopConfirmation> };
const policy: ToolRegistration['policy'] = { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' };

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

function availableProvider(plugin: ReturnType<PluginPackages['list']>[number]) {
  const provider = plugin.contributions?.speechToText;
  if (plugin.enabled && plugin.bundled && provider && plugin.mcpServers.some(({ name, localEntry }) => name === provider.server && localEntry)) return provider;
}

function assertMedia({ mime, size }: LibraryItem, maxBytes: number) {
  if (!/^(?:audio|video)\//u.test(mime)) throw new Error('Choose an audio or video file from the Library.');
  if (size < 1 || size > maxBytes) throw new Error(`Choose a nonempty recording up to ${Math.floor(maxBytes / 1024 ** 2)} MiB.`);
}

function selectedItem({ scopeOf, runId, reference, library }: Pick<Ports, 'library'> & { scopeOf: ScopeLookup; runId: string; reference: string }) {
  const scope = scopeOf({ runId });
  if (!scope?.libraryChatId || !scope.documentRefs?.includes(reference)) {
    throw new Error('Include the Library recording reference or attach the recording in the current message.');
  }
  return { item: visibleItem({ library, chatId: scope.libraryChatId, reference }), chatId: scope.libraryChatId };
}

function bindTranscribe({ packages, library, files, call, credentials, confirm }: Ports, scopeOf: ScopeLookup) {
  return async ({ data: { reference, provider: id }, runId, signal, options }: {
    data: Input; runId: string; signal: AbortSignal; options?: ToolExecutionOptions;
  }) => {
    const { item, chatId } = selectedItem({ scopeOf, runId, reference, library });
    const plugin = packages.get({ id });
    const provider = availableProvider(plugin);
    if (!provider) throw new Error('Enable a bundled speech-to-text provider in Agent Plugins.');
    assertMedia(item, provider.maxBytes);
    const target = { pluginId: id, target: provider.credentialTarget };
    const credentialId = credentials.pluginRefs.get(target);
    if (!credentialId) throw new Error(`Connect ${plugin.name} in its secure API-key card first.`);
    const validate = () => {
      signal.throwIfAborted();
      selectedItem({ scopeOf, runId, reference, library });
      const current = packages.get({ id });
      if (!current.enabled || current.digest !== plugin.digest || credentials.pluginRefs.get(target) !== credentialId) {
        throw new Error('The provider or its credential changed. Start a new request.');
      }
    };
    const ask = confirm({ label: 'transcription', confirmation: 'Send this Library recording to the speech-to-text provider?' });
    const { confirmed } = await ask({ context: { signal, onApprovalStateChange: options?.onApprovalStateChange },
      request: { remoteName: 'library_transcribe', arguments: { file: item.name, reference, provider: plugin.name, destination: provider.origin, bytes: item.size } } });
    if (!confirmed) return { status: 'declined' };
    validate();
    const credential = await requirePluginCredential({ ...credentials, ...target });
    validate();
    const result = await call({ id, server: provider.server, tool: provider.tool, credential, expectedRoot: plugin.root,
      args: { file: files.blobPath(item), name: item.name, mime: item.mime, size: item.size }, signal,
      callTimeoutMs: 180_000, maxResultBytes: 4 * 1024 * 1024, maxResultChars: 900_000 });
    validate();
    const vtt = toVtt(result);
    if (!vtt) return { status: 'no-speech' };
    const name = item.name.replace(/\.[^.]+$/u, '').slice(0, 215) || item.name.slice(0, 215);
    const saved = await library.save({ name: `${name} (transcript).vtt`, source: transcriptSource, link: { kind: 'chat', targetId: chatId },
      stage: ({ name }) => files.stageBytes({ name, bytes: Buffer.from(vtt) }), validate });
    return { status: 'saved', reference: libraryReference(saved), name: saved.name, path: `#/library/${saved.id}` };
  };
}

export function bindTranscriptionTools(ports: Ports) {
  const inFlight = new Set<string>();
  return (scopeOf: ScopeLookup): ToolRegistration[] => {
    const transcribe = bindTranscribe(ports, scopeOf);
    return [{
      descriptor: { id: 'list_transcription_providers', description: 'List enabled speech-to-text plugins, their upload limits and vault connection status.',
        readOnly: true, inputSchema: z.toJSONSchema(z.strictObject({})) },
      policy,
      handler: async () => ports.packages.list().flatMap((plugin) => {
        const provider = availableProvider(plugin);
        if (!provider) return [];
        const { id, name } = plugin;
        const { maxBytes, origin, credentialTarget } = provider;
        const connected = Boolean(ports.credentials.pluginRefs.get({ pluginId: id, target: credentialTarget }));
        return [{ id, name, maxBytes, origin, credentialTarget, connected }];
      }),
    }, {
      descriptor: { id: 'library_transcribe', description: 'With user approval, transcribe the selected audio or video through an enabled provider. Saves a time-coded Library transcript in this chat.',
        readOnly: false, inputSchema: z.toJSONSchema(input) },
      policy,
      handler: async ({ input: raw, run, signal }, options) => {
        const data = input.parse(raw);
        const key = JSON.stringify([scopeOf({ runId: run.id })?.libraryChatId, data.reference]);
        if (inFlight.has(key)) throw new ToolInputError({ message: 'A request for this recording is already in progress in this chat.' });
        inFlight.add(key);
        try { return await transcribe({ data, runId: run.id, signal, options }); }
        catch (error) {
          signal.throwIfAborted();
          throw new ToolInputError({ message: error instanceof Error ? error.message : 'Transcription could not finish.' });
        } finally { inFlight.delete(key); }
      },
    }];
  };
}
