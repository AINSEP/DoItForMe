import { mcpLimits } from '@difm/extensions';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createToolRegistry, createToolRegistrationScope, ToolInputError } from '@jini-ai/core';
import { createToolExecutor } from '@jini-ai/daemon';
import { buildFederatedMcpRegistrations, defaultFederationMessages, type FederationDeps, type McpSessionPort } from '@jini-ai/mcp/federation';
import type { PrepareRunTools } from '@jini-ai/daemon/host';
import { assertMcpCatalogBudget, assertMcpCatalogBytes, cancelledApproval, McpCatalogBudgetError, uniqueMcpCatalogTools } from '@difm/contracts';
import type { ApprovalCancelReason, ReportApprovalRefusal, AskChatApproval, BrowserAccess, BrowserTurnGrant, CommandCaller, CommandRegistrar } from '@difm/contracts';
import { redactData } from '../../contracts/redaction.ts';
import { defineCommand } from '@difm/commands';
import { type PluginPackages, bindMcpConnection } from '../composition/bridges/extensions-adapters.ts';
import { ainsepStatusInput, ainsepStatusOutput, type AinsepStatus } from '../../contracts/ainsep-browser.ts';

import type { ChatRunMcpSlot } from '../composition/bridges/chat-adapters.ts';
type AinsepLaunch = { command: string; args: [string, 'mcp'] };
type FixtureRun = Omit<ChatRunMcpSlot, 'start'> & { start: (interactive: boolean, run: () => Promise<void>) => Promise<void> };
type Companion = {
  readCompanion: (evalRoot?: string) => Promise<{ installed: boolean; bridgeVersion: number | null; launch?: AinsepLaunch; error?: unknown }>;
  bindFixtureBrowserRun: (input: {
    fixtureRunConfig: () => Promise<Companion>; fixtureLaunch: () => Promise<AinsepLaunch | undefined>;
  }) => FixtureRun;
  companionStatus: (input: { evalRoot?: string; enabled: () => boolean;
    live: (launch: AinsepLaunch, signal?: AbortSignal) => Promise<AinsepStatus['browsers']>; signal?: AbortSignal }) => Promise<AinsepStatus>;
};
type Prepare = PrepareRunTools<BrowserTurnGrant>;
type Confirm = NonNullable<FederationDeps['confirmCall']>;
type ApprovalTarget = { target: string; action: string };
type ResolveApprovalTarget = (name: string, args: unknown) => ApprovalTarget | undefined;
const jini = { ToolInputError, createToolRegistry, createToolRegistrationScope, createToolExecutor, buildFederatedMcpRegistrations, defaultFederationMessages };
const catalogBudget = { assertMcpCatalogBudget, assertMcpCatalogBytes, uniqueMcpCatalogTools };
type Catalog = { prepareBrowserCatalog: (input: { session: McpSessionPort; runId: string; access?: BrowserAccess; isEnabled: () => boolean;
  limits: typeof mcpLimits; catalogBudget: typeof catalogBudget; maySend: (input: unknown) => boolean; confirmCall: (rememberKey: () => string | undefined, permits: (name: string, args: unknown) => boolean, target: ResolveApprovalTarget) => Confirm; jini: typeof jini }) => Promise<NonNullable<Awaited<ReturnType<Prepare>>>> };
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
  return (launch: AinsepLaunch) => connect({ id: 'ainsep-browser', config: { transport: 'stdio', label: 'AINSEP', ...launch } });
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

type BrowserConfirmation = Parameters<Confirm>[0];

function browserApprovalCard({ context, request }: BrowserConfirmation, target?: ApprovalTarget): Parameters<AskChatApproval>[0] {
  const details = target
    ? [{ label: 'Target', value: target.target }]
    : [{ label: 'Operation', value: request.remoteName.replace(/^browser_/u, '').replaceAll('_', ' ') }];
  return { batchable: false, signal: context.signal, input: request.arguments,
    danger: target ? target.action === 'Delete' : request.destructive,
    descriptor: { id: request.toolId, metadata: {
      title: 'Browser action', summary: 'Review the action and its target before it runs.',
      actionVerb: target?.action ?? 'Approve action',
    } }, details, detailsAreComplete: true };
}

type Answer = { confirmed: boolean; refusal?: Parameters<ReportApprovalRefusal>[0]; stopped: boolean; changed: boolean };

// A silent `false` from the chat card means the run ended: a decline or an expiry is always reported.
function cancelReason({ confirmed, refusal, stopped, changed }: Answer): ApprovalCancelReason | undefined {
  if (!confirmed) return refusal ?? 'stopped';
  if (stopped) return 'stopped';
  return changed ? 'browser-changed' : undefined;
}

function recordedDecision(reason: ApprovalCancelReason | undefined) {
  if (!reason) return 'approved' as const;
  return reason === 'declined' || reason === 'expired' ? reason : 'abandoned' as const;
}

async function askBrowserApproval(call: BrowserConfirmation, ask: AskChatApproval, rememberKey: () => string | undefined, target?: ApprovalTarget) {
  const { context } = call;
  context.onApprovalStateChange?.({ pending: true });
  let decision: ReturnType<typeof recordedDecision> = 'abandoned';
  try {
    const browser = rememberKey();
    let refusal: Answer['refusal'];
    const confirmed = await ask({ ...browserApprovalCard(call, target), refused: (why) => { refusal = why; } });
    const reason = cancelReason({ confirmed, refusal, stopped: context.signal.aborted, changed: rememberKey() !== browser });
    decision = recordedDecision(reason);
    return reason ? cancelledApproval(reason) : { confirmed: true as const };
  } finally {
    context.onApprovalStateChange?.({ pending: false, decision });
  }
}

export function confirmThroughChat(ask: AskChatApproval | undefined, rememberKey: () => string | undefined, permits: (name: string, args: unknown) => boolean, access?: BrowserAccess, target?: ResolveApprovalTarget): Confirm {
  return async (call) => {
    const { context, request } = call;
    if (context.signal.aborted) return cancelledApproval('stopped');
    if (!maySend(request.arguments) || !permits(request.remoteName, request.arguments)) return cancelledApproval('not-allowed');
    // The catalog's dispatch guard still enforces operation and tab ownership.
    if (access === 'full' || access === 'read-only') return { confirmed: true };
    if (!ask || access === 'none') return cancelledApproval('not-allowed');
    return askBrowserApproval(call, ask, rememberKey, target?.(request.remoteName, request.arguments));
  };
}

export function bindPrepareRun({ companion, catalog, enabled, connect, report }: {
  companion: () => Promise<Companion>; catalog: () => Promise<Catalog>;
  enabled: () => boolean; connect: ReturnType<typeof bindCompanionConnection>; report: (error: unknown) => void;
}): Prepare {
  return async ({ runId, scope }, optional) => {
    if (scope?.browserControl !== 'ainsep' || !enabled()) return;
    let session: McpSessionPort | undefined;
    // An abort is not a failure, and neither is a companion that is not installed or not running (no error).
    const unavailable = (error: unknown) => {
      if (error && !optional?.signal?.aborted) report(error);
      return undefined;
    };
    try {
      const { launch, error } = await (await companion()).readCompanion();
      if (!launch) return unavailable(error);
      optional?.signal?.throwIfAborted();
      const connection = session = await connect(launch);
      const { prepareBrowserCatalog } = await catalog();
      const prepared = await prepareBrowserCatalog({ session: connection, runId, isEnabled: enabled, limits: mcpLimits,
        maySend, jini, catalogBudget, access: scope.browserAccess,
        confirmCall: (rememberKey, permits, target) => confirmThroughChat(scope.approveInChat, rememberKey, permits, scope.browserAccess, target) });
      return { ...prepared, release: () => connection.close({}) };
    } catch (error) {
      await session?.close({}).catch(() => {});
      if (error instanceof McpCatalogBudgetError) throw error;
      // Browser unavailability does not prevent a workspace-only chat.
      return unavailable(error);
    }
  };
}

export async function bindAinsep({ packages, registry, appVersion, report, disabled = false, evalRoot }: {
  packages: PluginPackages; registry: CommandRegistrar<CommandCaller>; appVersion: string; disabled?: boolean; evalRoot?: string;
  report: (error: unknown) => void;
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
    description: 'Check AINSEP browser-companion installation, bridge compatibility, and live connected browsers.\nUse when: verifying whether AINSEP is installed, enabled, compatible, and connected to Chrome or Firefox before using browser-tab actions, or giving the user the install guide URL.\nDon\'t use when: changing Settings → How the AI can act or toggling Claude in Chrome (use action.settings) or choosing an action mode (use action.route).\nArguments: takes an empty object `{}`.\nReturns: `{ installed, enabled, bridgeVersion, compatible, browsers, installUrl }` where `browsers` is an array of connected browser names (`[]` means none connected, `null` means live connections could not be checked).\nSide effects: none (read-only; briefly opens and closes an AINSEP stdio session with a 3-second timeout when enabled).\nFails when: CommandRefusal(\'INPUT\') if unexpected arguments are passed; or returns `browsers: null` if live check times out or fails.\nKeywords: browser connection status, ainsep status, chrome firefox bridge. Example requests: "is my Chrome browser connected to AINSEP?"; "check if the browser companion is installed".',
    apply: (_input, caller) => status(caller.signal),
  }));
  // Fixture MCP is injected only into isolated CLI runs so its scripted reviews
  // remain exact. Production uses the run-scoped Jini catalog and inline cards.
  return { connected: async () => (await status()).browsers?.some((name) => name !== 'firefox') === true,
    prepareRun: bindPrepareRun({ companion, catalog, enabled: () => !evalRoot && enabled(), connect, report }),
    fixtureRuns: evalRoot ? (await companion()).bindFixtureBrowserRun({
      fixtureRunConfig: companion,
      fixtureLaunch: async () => enabled() ? (await (await companion()).readCompanion(evalRoot)).launch : undefined,
    }) : undefined };
}

export type Ainsep = Awaited<ReturnType<typeof bindAinsep>>;
