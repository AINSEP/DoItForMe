import { workspaceFileGrants } from '../workspace-files.ts';
import { z } from 'zod';
import type { Command } from '@difm/commands';
import type { PluginContributions } from '../../contracts/plugin-contributions.ts';
import type { CommandCaller, DesktopRegistry } from '../commands/service.ts';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import type { PluginSecretRefs } from '../composition/bridges/vault-ports.ts';
import type { VaultCredentialUse } from '@difm/contracts';
import { generateMedia, sourceImage } from './action-media.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { ActionRouter } from '../action-modes/router.ts';
import type { PluginRecord } from './registry.ts';
import type { PluginPackages } from './packages.ts';

const input = z.record(z.string(), z.json());
const estimate = z.strictObject({
  credential: z.string().max(64), estimatedUsd: z.number().positive().max(1000),
  label: z.string().trim().min(1).max(120), arguments: input,
});

type Ports = {
  registry: DesktopRegistry; router?: ActionRouter; packages: PluginPackages; call: LocalPluginMcp; library: DesktopLibrary;
  credentials: { pluginRefs: Pick<PluginSecretRefs, 'get'>; secrets: VaultCredentialUse };
  scopeOf: (input: { runId: string }) => DesktopRunScope | null;
};

type Action = NonNullable<PluginContributions['actions']>[string];

type ActionPorts = Omit<Ports, 'registry'> & { plugin: PluginRecord; server: string; id: string; action: Action };

function pluginAction(ports: ActionPorts): Command<CommandCaller> {
  const { packages, plugin, id, action } = ports;
  const available = () => {
    try {
      const current = packages.get({ id: plugin.id });
      return current.enabled && current.bundled === true && current.digest === plugin.digest;
    } catch { return false; }
  };
  return {
    available,
    info: { id, description: action.label, inputSchema: z.toJSONSchema(input), example: input.parse({}), outputSchema: {}, risk: 'external', undoable: false, background: true },
    prepare: (raw, caller) => prepareAction({ ...ports, available, raw, caller }),
  };
}

function prepareAction({ raw, caller, library, call, credentials, scopeOf, plugin, server, id, action, available, router }: ActionPorts & {
  raw: unknown; caller: CommandCaller; available: () => boolean;
}): ReturnType<Command<CommandCaller>['prepare']> {
  const args = input.parse(raw);
  const scope = scopeOf({ runId: caller.turn });
  const signal = caller.signal;
  if (!signal || !scope || scope.task || (scope.toolProfile !== 'full' && !scope.phone) || !available()) throw new Error('This plugin action is unavailable.');
  if (JSON.stringify(args).length > 8_000) throw new Error('The request is too large.');
  const access = { library, chatId: scope.scheduled ? undefined : scope.libraryChatId, approved: workspaceFileGrants(scope) };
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
      if (!keyId) throw new Error('Open API Keys and connect the requested plugin provider.');
      const reference = z.string().regex(/^LIB:[0-9a-f-]{36}$/u).optional().parse(quote.arguments['imageReference']);
      const source = sourceImage(access, reference);
      approvedRequest = { args: quote.arguments, target, keyId, title: quote.label, reference, sourceId: source?.id };
      return { description: `${quote.label} · Estimated ` + 'US$' + quote.estimatedUsd.toFixed(4) + '. The provider determines the final charge.',
        payload: quote.arguments };
    },
    apply: async () => {
      if (!approvedRequest) throw new Error('Approval is required.');
      const { keyId, target, title, reference, sourceId } = approvedRequest;
      const credential = await credentials.secrets.resolve({ id: keyId }).catch(() => undefined);
      const source = sourceImage(access, reference);
      if (!credential || !available() || credentials.pluginRefs.get({ pluginId: plugin.id, target }) !== keyId || source?.id !== sourceId) {
        throw new Error('The plugin, credential, or source image changed. Review a new request.');
      }
      scope.phone?.check();
      signal.throwIfAborted();
      const generate = () => generateMedia({ access, source, title, signal, emit: caller.tool?.options?.emitSurface, reportProgress: scope.reportProgress,
        run: (output) => call({ ...base, tool: id, args: approvedRequest!.args, credential, output, callTimeoutMs: 275_000 }) });
      const result = await (router ? router.perform({ mode: 'plugin', target: plugin.id, operation: id, caller: { ...caller, chatScope: scope } }, generate) : generate());
      return { output: result };
    },
  };
}

export function registerPluginActions({ registry, ...ports }: Ports) {
  for (const plugin of ports.packages.listBundled()) {
    const servers = plugin.mcpServers.filter(({ localEntry }) => localEntry);
    const server = servers.length === 1 ? servers[0]?.name : undefined;
    if (!server) continue;
    for (const [id, action] of Object.entries(plugin.contributions?.actions ?? {})) {
      if (!registry.describe(id)) registry.register(pluginAction({ ...ports, plugin, server, id, action }));
    }
  }
}
