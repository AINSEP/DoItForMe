import { workspaceFileGrants } from '../../workspace-files.ts';
import type { LibraryItem } from '@difm/library-media';
import type { CommandCaller, DesktopRegistry } from '../../commands/service.ts';
import type { DesktopLibrary } from './library-resources.ts';
import { maxDocumentText } from '../../notes/adapters/file-import.ts';
import { requirePluginCredential, type PluginToolCredentials } from '../../plugins/invoke-tool.ts';
import type { LocalPluginMcp } from '../../plugins/local-mcp.ts';
import type { PluginPackages } from '../../plugins/packages.ts';
import type { PluginRecord } from '../../plugins/registry.ts';
import { transcriptionCommands, visibleItem, type TranscriptionInput } from '@difm/library-media/tools';

type Ports = Pick<DesktopLibrary, 'library' | 'files'> & { packages: PluginPackages; call: LocalPluginMcp;
  credentials: PluginToolCredentials;
  fixture?: (signal: AbortSignal) => Promise<unknown>;
};
const fixtureInfo = { id: 'eval-speech', name: 'Eval Speech', maxBytes: 8 * 1024 * 1024,
  origin: 'https://speech.eval.invalid', credentialTarget: 'eval-only', connected: true };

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
  if (!credentialId) throw new Error(`Connect ${plugin.name} in its secure API-key card first.`);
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

function bindUpload(ports: Ports, data: TranscriptionInput, caller: CommandCaller) {
  return async ({ signal, validate }: { signal: AbortSignal; validate: () => void }) => {
    if (ports.fixture) return ports.fixture(signal);
    const { credentials, files, call } = ports;
    const { item, plugin, provider, target } = currentRequest(ports, data, caller);
    if (!target || !('root' in plugin) || !('server' in provider)) throw new Error('Invalid transcription provider.');
    const credential = await requirePluginCredential({ ...credentials, ...target });
    validate();
    return call({ id: plugin.id, server: provider.server, tool: provider.tool, credential, expectedRoot: plugin.root,
      args: { file: files.blobPath(item), name: item.name, mime: item.mime, size: item.size }, signal,
      callTimeoutMs: 180_000, maxResultBytes: 4 * 1024 * 1024, maxResultChars: 900_000 });
  };
}

export function registerTranscriptionCommands({ registry, ...ports }: Ports & { registry: DesktopRegistry }) {
  for (const definition of transcriptionCommands<CommandCaller>({
    ...ports, maxDocumentText, providers: () => listProviders(ports),
    request: (data, caller) => ({ ...currentRequest(ports, data, caller), upload: bindUpload(ports, data, caller) }),
  })) registry.register(definition);
}
