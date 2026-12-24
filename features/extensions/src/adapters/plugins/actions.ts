import { z } from 'zod';
import { CHANGED, CommandRefusal, type Caller as RegistryCaller, type Command } from '@difm/commands';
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
    approvalBinding: { definitionVersion: '1', freshness: { kind: 'revision',
      async readRevision() {
        if (!available() || !plugin.digest) throw new Error('The plugin action changed.');
        return [{ kind: 'plugin', id: plugin.id, version: plugin.digest }];
      } } },
    info: { id,
      approvalCopy: { title: action.label + '?', summary: 'Sends your request to the provider, which charges your account with them.', actionVerb: 'Generate' },
      description: action.label + '. Connect the requested provider in API Keys before generating.\nUse when: Running this bundled media plugin action after that provider API key is connected.\nDon\'t use when: Connecting or managing provider API keys — use ui.open_keys or secrets.requestCredential instead; calling a general user-configured external MCP integration — use integration.call instead.\nArguments: JSON object of provider action parameters (serialized JSON at most 8,000 chars; include an approved LIB:<uuid> imageReference when required by the action).\nReturns: Generated media result object from generateMedia (including saved Library asset details).\nSide effects: Requests a cost quote, prompts the owner for external-action approval with the estimated USD cost, calls the external media provider, saves the generated media to the Library, and emits a preview surface when available.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if the required provider credential is not connected in API Keys; CHANGED if the plugin, credential, or source image changed during approval; CommandApprovalError if declined/cancelled; Error if the plugin action is unavailable, input exceeds 8,000 chars, or the plugin quote fails; INPUT on invalid JSON; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: generate media, bundled plugin action, paid provider generation. Examples: "Generate media with this connected plugin"; "Run the quoted media generation action".', inputSchema: z.toJSONSchema(input), example: input.parse({}), outputSchema: {}, risk: 'external', undoable: false, background: true },
    prepare: (raw, caller) => prepareAction({ ...ports, available, raw, caller }),
  };
}

type ApprovedRequest = {
  args: Record<string, unknown>; target: string; keyId: string; title: string;
  reference?: string; sourceVersion?: string;
};

function quoteTargets(request: ApprovedRequest | undefined, lookup: (target: string) => string | undefined, access: MediaAccess) {
  if (!request) throw new Error('A quote is required.');
  const { target, reference } = request;
  const key = lookup(target);
  if (!key) throw new Error('The reviewed credential is unavailable.');
  const source = sourceImage(access, reference);
  return [
    { kind: 'plugin-credential', id: target, version: key },
    ...(source ? [{ kind: 'library-image', id: source.id, version: JSON.stringify(source) }] : []),
  ];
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
  let approvedRequest: ApprovedRequest | undefined;
  const lookup = (target: string) => credentials.pluginRefs.get({ pluginId: plugin.id, target });
  return {
    risk: 'external',
    readQuoteTargets: async () => quoteTargets(approvedRequest, lookup, access),
    quote: async () => {
      const quote = estimate.parse(await call({ ...base, tool: action.quote, args }));
      const target = Object.hasOwn(action.credentials, quote.credential) ? action.credentials[quote.credential] : undefined;
      if (!target) throw new Error('The plugin did not select a declared credential.');
      const keyId = lookup(target);
      if (!keyId) throw new CommandRefusal('HUMAN_REQUIRED');
      const reference = z.string().regex(/^LIB:[0-9a-f-]{36}$/u).optional().parse(quote.arguments['imageReference']);
      const source = sourceImage(access, reference);
      approvedRequest = { args: quote.arguments, target, keyId, title: quote.label, reference, sourceVersion: JSON.stringify(source) };
      return { description: `${quote.label} · Estimated ` + 'US$' + quote.estimatedUsd.toFixed(4) + '. The provider determines the final charge.',
        payload: quote.arguments };
    },
    apply: async () => {
      if (!approvedRequest) throw new Error('Approval is required.');
      const { keyId, target, title, reference, sourceVersion } = approvedRequest;
      const credential = await credentials.secrets.resolve({ id: keyId }).catch(unavailableCredential);
      const source = sourceImage(access, reference);
      if (!credential || !available() || lookup(target) !== keyId || JSON.stringify(source) !== sourceVersion) {
        throw new CommandRefusal(CHANGED, 'The plugin, credential, or source image changed. Review a new request.');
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
