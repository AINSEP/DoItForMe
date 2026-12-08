import { z } from 'zod';
import { CommandRefusal, type Caller as RegistryCaller, type Command } from '@difm/commands';
import type { PluginContributions, VaultCredentialUse } from '@difm/contracts';
import type { SurfaceEmitter } from '@jini-ai/core';
import { generateMedia, sourceImage, type MediaAccess } from './action-media.ts';
import { reportExtensionFailure } from '../failures.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { PluginRecord } from './registry.ts';
import type { PluginPackages } from './packages.ts';

function unavailableCredential(error: unknown) {
  reportExtensionFailure(error, 'Resolve a media plugin credential');
  return undefined;
}

const input = z.record(z.string(), z.json());
const estimate = z.strictObject({
  credential: z.string().max(64), estimatedUsd: z.number().positive().max(1000),
  label: z.string().trim().min(1).max(120), arguments: input,
});

type Scope = {
  signal: AbortSignal;
  access: MediaAccess;
  reportProgress?: (message: string) => void;
  emit?: SurfaceEmitter;
  check: () => void;
  perform: <T>(target: string, operation: string, run: () => Promise<T>) => Promise<T>;
};
type Ports<Caller extends RegistryCaller> = {
  registry: { register: (command: Command<Caller>) => unknown; describe: (id: string) => unknown };
  packages: Pick<PluginPackages, 'get' | 'listBundled'>;
  call: LocalPluginMcp;
  credentials: { pluginRefs: { get: (input: { pluginId: string; target: string }) => string | undefined }; secrets: VaultCredentialUse };
  scopeFor: (caller: Caller) => Scope | undefined;
};

type Action = NonNullable<PluginContributions['actions']>[string];

type ActionPorts<Caller extends RegistryCaller> = Omit<Ports<Caller>, 'registry'> & { plugin: PluginRecord; server: string; id: string; action: Action };

function pluginAction<Caller extends RegistryCaller>(ports: ActionPorts<Caller>): Command<Caller> {
  const { packages, plugin, id, action } = ports;
  const available = () => {
    try {
      const current = packages.get({ id: plugin.id });
      return current.enabled && current.bundled === true && current.digest === plugin.digest;
    } catch (error) {
      reportExtensionFailure(error, 'Read the current media plugin record');
      return false;
    }
  };
  return {
    available,
    info: { id, description: action.label + '. Connect the requested provider in API Keys before generating.', inputSchema: z.toJSONSchema(input), example: input.parse({}), outputSchema: {}, risk: 'external', undoable: false, background: true },
    prepare: (raw, caller) => prepareAction({ ...ports, available, raw, caller }),
  };
}

function prepareAction<Caller extends RegistryCaller>({ raw, caller, call, credentials, scopeFor, plugin, server, id, action, available }: ActionPorts<Caller> & {
  raw: unknown; caller: Caller; available: () => boolean;
}): ReturnType<Command<Caller>['prepare']> {
  const args = input.parse(raw);
  const scope = scopeFor(caller);
  if (!scope || !available()) throw new Error('This plugin action is unavailable.');
  if (JSON.stringify(args).length > 8_000) throw new Error('The request is too large.');
  const { access, signal } = scope;
  const base = { id: plugin.id, server, signal, expectedRoot: plugin.root };
  let approvedRequest: { args: Record<string, unknown>; target: string; keyId: string; title: string;
    reference?: string; sourceId?: string } | undefined;
  const revision = () => available() && approvedRequest ? JSON.stringify([
    plugin.digest, credentials.pluginRefs.get({ pluginId: plugin.id, target: approvedRequest.target }),
    sourceImage(access, approvedRequest.reference)?.id,
  ]) : '';
  return {
    risk: 'external',
    revision,
    quote: async () => {
      const quote = estimate.parse(await call({ ...base, tool: action.quote, args }));
      const target = Object.hasOwn(action.credentials, quote.credential) ? action.credentials[quote.credential] : undefined;
      if (!target) throw new Error('The plugin did not select a declared credential.');
      const keyId = credentials.pluginRefs.get({ pluginId: plugin.id, target });
      if (!keyId) throw new CommandRefusal('HUMAN_REQUIRED');
      const reference = z.string().regex(/^LIB:[0-9a-f-]{36}$/u).optional().parse(quote.arguments['imageReference']);
      const source = sourceImage(access, reference);
      approvedRequest = { args: quote.arguments, target, keyId, title: quote.label, reference, sourceId: source?.id };
      return { description: `${quote.label} · Estimated ` + 'US$' + quote.estimatedUsd.toFixed(4) + '. The provider determines the final charge.',
        payload: quote.arguments };
    },
    apply: async () => {
      if (!approvedRequest) throw new Error('Approval is required.');
      const { keyId, target, title, reference, sourceId } = approvedRequest;
      const credential = await credentials.secrets.resolve({ id: keyId }).catch(unavailableCredential);
      const source = sourceImage(access, reference);
      if (!credential || !available() || credentials.pluginRefs.get({ pluginId: plugin.id, target }) !== keyId || source?.id !== sourceId) {
        throw new Error('The plugin, credential, or source image changed. Review a new request.');
      }
      scope.check();
      signal.throwIfAborted();
      const generate = () => generateMedia({ access, source, title, signal, emit: scope.emit, reportProgress: scope.reportProgress,
        run: (output) => call({ ...base, tool: id, args: approvedRequest!.args, credential, output, callTimeoutMs: 275_000 }) });
      const result = await scope.perform(plugin.id, id, generate);
      return { output: result };
    },
  };
}

export function registerPluginActions<Caller extends RegistryCaller>({ registry, ...ports }: Ports<Caller>) {
  for (const plugin of ports.packages.listBundled()) {
    const servers = plugin.mcpServers.filter(({ localEntry }) => localEntry);
    const server = servers.length === 1 ? servers[0]?.name : undefined;
    if (!server) continue;
    for (const [id, action] of Object.entries(plugin.contributions?.actions ?? {})) {
      if (!registry.describe(id)) registry.register(pluginAction({ ...ports, plugin, server, id, action }));
    }
  }
}
