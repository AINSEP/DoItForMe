import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createToolRegistry, createToolRegistrationScope, ToolInputError } from '@jini-ai/core';
import { createToolExecutor } from '@jini-ai/daemon';
import { buildFederatedMcpRegistrations, defaultFederationMessages, type FederationDeps, type McpSessionPort } from '@jini-ai/mcp/federation';
import type { PrepareRunTools } from '@jini-ai/daemon/host';
import type { AskChatApproval, BrowserTurnGrant, CommandCaller, CommandRegistrar } from '@difm/contracts';
import { redactData } from '../../contracts/redaction.ts';
import { defineCommand } from '@difm/commands';
import { type PluginPackages, bindMcpConnection, mcpLimits } from '../composition/bridges/extensions-adapters.ts';
import { withToolExamples } from './schema-examples.ts';
import { ainsepStatusInput, ainsepStatusOutput, type AinsepStatus } from '../../contracts/ainsep-browser.ts';

import type { ChatRunMcpSlot } from '../composition/bridges/chat-adapters.ts';
type AinsepLaunch = { command: string; args: [string, 'mcp'] };
type FixtureRun = Omit<ChatRunMcpSlot, 'start'> & { start: (interactive: boolean, run: () => Promise<void>) => Promise<void> };
type Companion = {
  readCompanion: (evalRoot?: string) => Promise<{ installed: boolean; bridgeVersion: number | null; launch?: AinsepLaunch }>;
  bindFixtureBrowserRun: (input: {
    fixtureRunConfig: () => Promise<Companion>; fixtureLaunch: () => Promise<AinsepLaunch | undefined>;
  }) => FixtureRun;
  companionStatus: (input: { evalRoot?: string; enabled: () => boolean;
    live: (launch: AinsepLaunch, signal?: AbortSignal) => Promise<AinsepStatus['browsers']>; signal?: AbortSignal }) => Promise<AinsepStatus>;
};
type Prepare = PrepareRunTools<BrowserTurnGrant>;
type Confirm = NonNullable<FederationDeps['confirmCall']>;
const jini = { ToolInputError, createToolRegistry, createToolRegistrationScope, createToolExecutor, buildFederatedMcpRegistrations, defaultFederationMessages };
type Catalog = { prepareBrowserCatalog: (input: { session: McpSessionPort; runId: string; isEnabled: () => boolean;
  limits: typeof mcpLimits; maySend: (input: unknown) => boolean; confirmCall: Confirm; jini: typeof jini }) => Promise<NonNullable<Awaited<ReturnType<Prepare>>>> };
const command = defineCommand<CommandCaller>();
const id = 'ainsep';

function browserNames(result: unknown): NonNullable<AinsepStatus['browsers']> | null {
  if (!result || typeof result !== 'object' || !('browsers' in result) || !Array.isArray(result.browsers)) return null;
  const known = ['chrome', 'chromium', 'chrome-for-testing', 'firefox'] as const;
  return known.filter((name) => (result.browsers as unknown[]).some((item) =>
    item && typeof item === 'object' && 'browser' in item && item.browser === name));
}

function bindCompanionConnection(appVersion: string) {
  const connect = bindMcpConnection({ appVersion });
  return async (launch: AinsepLaunch) => withToolExamples(await connect({ id: 'ainsep-browser', config: { transport: 'stdio', label: 'AINSEP', ...launch } }));
}

async function liveBrowsers(connect: ReturnType<typeof bindCompanionConnection>, launch: AinsepLaunch, signal?: AbortSignal) {
  const session = await connect(launch);
  try {
    const deadline = AbortSignal.timeout(3_000);
    const result = await session.callTool({ name: 'list_connected_browsers', arguments: {} },
      { signal: signal ? AbortSignal.any([signal, deadline]) : deadline });
    return result.isError ? null : browserNames(result.structuredContent);
  } finally {
    await session.close({});
  }
}

const maySend = (input: unknown) => JSON.stringify(input) === JSON.stringify(redactData(input));
const refused = { confirmed: false as const, result: { cancelled: true } };

function confirmThroughChat(ask: AskChatApproval | undefined): Confirm {
  return async ({ context, request }) => {
    if (!ask || context.signal.aborted || !maySend(request.arguments)) return refused;
    context.onApprovalStateChange?.({ pending: true });
    let confirmed = false;
    try {
      confirmed = await ask({ signal: context.signal, input: request.arguments, danger: request.destructive,
        descriptor: { id: request.toolId, inputSchema: request.inputSchema, metadata: {
          title: 'Allow this AINSEP browser action?', summary: 'Review the browser operation and its arguments.',
          actionVerb: 'Allow action',
        } }, details: [{ label: 'Operation', value: request.remoteName }] }) && !context.signal.aborted;
      return confirmed ? { confirmed: true } : refused;
    } finally {
      context.onApprovalStateChange?.({ pending: false, decision: confirmed ? 'approved' : 'declined' });
    }
  };
}

function bindPrepareRun({ companion, catalog, enabled, connect }: {
  companion: () => Promise<Companion>; catalog: () => Promise<Catalog>;
  enabled: () => boolean; connect: ReturnType<typeof bindCompanionConnection>;
}): Prepare {
  return async ({ runId, scope }, optional) => {
    if (scope?.browserControl !== 'ainsep' || !enabled()) return;
    let session: McpSessionPort | undefined;
    try {
      const { launch } = await (await companion()).readCompanion();
      if (!launch || optional?.signal?.aborted) return;
      const connection = session = await connect(launch);
      const { prepareBrowserCatalog } = await catalog();
      const prepared = await prepareBrowserCatalog({ session: connection, runId, isEnabled: enabled, limits: mcpLimits,
        maySend, jini, confirmCall: confirmThroughChat(scope.approveInChat) });
      return { ...prepared, release: () => connection.close({}) };
    } catch {
      // Browser unavailability does not prevent a workspace-only chat.
      await session?.close({}).catch(() => {});
    }
  };
}

export async function bindAinsep({ packages, registry, appVersion, disabled = false, evalRoot }: {
  packages: PluginPackages; registry: CommandRegistrar<CommandCaller>; appVersion: string; disabled?: boolean; evalRoot?: string;
}) {
  const root = path.join(packages.bundledDir, id);
  const moduleUrl = (file: string) => pathToFileURL(path.join(root, file)).href;
  const companion = () => import(moduleUrl('companion.mjs')) as Promise<Companion>;
  const catalog = () => import(moduleUrl('catalog.mjs')) as Promise<Catalog>;
  const enabled = () => {
    if (disabled) return false;
    const plugin = packages.find({ id });
    return plugin?.bundled === true && plugin.enabled;
  };
  const connect = bindCompanionConnection(appVersion);
  const status = async (signal?: AbortSignal): Promise<AinsepStatus> => {
    if (disabled) return { installed: false, enabled: false, bridgeVersion: null, compatible: false, browsers: null, installUrl: 'https://github.com/AINSEP/ainsep-in-browsers' };
    const bundled = await companion();
    return bundled.companionStatus({ evalRoot, enabled, signal, live: (launch, pending) => liveBrowsers(connect, launch, pending) });
  };
  registry.register(command({
    id: 'browser.ainsep_status', input: ainsepStatusInput, output: ainsepStatusOutput, risk: 'read',
    description: 'Check AINSEP installation, bridge compatibility and live connected browsers in Settings. Returns the Chrome and Firefox installation guide URL. An empty browser list means none are connected. A null list means live connections could not be checked.',
    apply: (_input, caller) => status(caller.signal),
  }));
  // Fixture MCP is injected only into isolated CLI runs so its scripted reviews
  // remain exact. Production uses the run-scoped Jini catalog and inline cards.
  return { connected: async () => (await status()).browsers?.some((name) => name !== 'firefox') === true,
    prepareRun: bindPrepareRun({ companion, catalog, enabled: () => !evalRoot && enabled(), connect }),
    fixtureRuns: evalRoot ? (await companion()).bindFixtureBrowserRun({
      fixtureRunConfig: companion,
      fixtureLaunch: async () => enabled() ? (await (await companion()).readCompanion(evalRoot)).launch : undefined,
    }) : undefined };
}

export type Ainsep = Awaited<ReturnType<typeof bindAinsep>>;
