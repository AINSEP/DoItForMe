import { createAttendedExecutor, type CliApprovals } from './chat-cli-approvals.js';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { createAgentExecutor, EventLog, RunLifecycle } from '@jini-ai/daemon';
import type { AssistantHostRequired } from '@jini-ai/daemon/host';
import { createNodeCredentialCrypto } from '@jini-ai/daemon/run-credentials';
import type { ChatMessage } from '@jini-ai/chat';
import type { ErrorReporter } from '@jini-ai/core/errors/reporter';
import type { NativeCapabilities } from '@jini-ai/core/contracts/agents';
import { fastApiId, knownSecretValues, redactSecrets, rememberSecret, type GeminiToolState, type ChatNativeRun } from '@difm/contracts';
import { withRunHttpMcp, type CommandMcpMount } from './chat-mcp-transport.js';
import type { DesktopAgentRuntime } from './desktop-agent-runtime.js';
import { observeReplyActivity } from './reply-activity.js';

type Factory = typeof createAgentExecutor;
type Executor = ReturnType<Factory>;
type Driver = Parameters<Factory>[0];
type McpInjection = NonNullable<NonNullable<Parameters<Factory>[1]>['mcpJsonInjection']>;
type CheckGemini = (tools: DesktopAgentRuntime['geminiTools'], status: GeminiToolState, evaluation: boolean) => void;

export interface ChatStartupSlot {
  ports(driver: Driver): Driver;
  bridge(input: McpInjection): McpInjection;
  execute<T>(runId: string, work: () => Promise<T>, resumeSessionId?: string | null): Promise<T>;
}

export type ChatRunMcpSlot = {
  ports: (driver: Driver) => Driver;
  injection: (input: McpInjection) => McpInjection;
  start: (runId: string, work: () => ReturnType<Executor['run']>) => ReturnType<Executor['run']>;
};

export function bindChatExecutor({ commandTools, startupToolIds, onLifecycle, openFast, observeNative, hasReplyText, startup, usesChatBridge, runMcp, onRunSettled, runNotice, approvals }: {
  commandTools: CommandMcpMount;
  runMcp?: ChatRunMcpSlot; approvals?: CliApprovals;
  onRunSettled?: (runId: string) => Promise<void> | undefined;
  /** Something learned after the turn was planned that the assistant must know before it answers. Read once. */
  runNotice?: (runId: string) => string | undefined;
  openFast?: (input: { lifecycle: RunLifecycle; bridge: McpInjection }) => Executor['run'];
  observeNative?: (lifecycle: RunLifecycle, runs: Map<string, ChatNativeRun>) => RunLifecycle;
  usesChatBridge: (agent: { id: string; model?: string }) => boolean;
  startupToolIds: (input: { runId: string }) => readonly string[]; onLifecycle: (lifecycle: RunLifecycle) => void;
  hasReplyText: (id: string) => boolean;
  startup: ChatStartupSlot;
}): typeof createAgentExecutor {
  const create = createAttendedExecutor(approvals);
  return (required, options = {}) => {
    onLifecycle(required.lifecycle);
    const runs = new Map<string, ChatNativeRun>();
    const observed = observeReplyActivity(required.lifecycle, hasReplyText);
    const driver = { ...required, lifecycle: observeNative?.(observed, runs) ?? observed };
    const { mcpJsonInjection, ...unbridgedOptions } = options;
    if (!mcpJsonInjection) throw new Error('The assistant requires staged CLI configuration.');
    const unbridged = create(startup.ports(driver), unbridgedOptions);
    const bridge = startup.bridge(withRunHttpMcp({ ...mcpJsonInjection, startupToolIds }, commandTools));
    const ports = startup.ports(driver);
    const bridged = create(runMcp?.ports(ports) ?? ports, {
      ...unbridgedOptions, mcpJsonInjection: runMcp?.injection(bridge) ?? bridge,
    });
    // agy receives only its run key through the existing, verified Jini bridge.
    const inherited = create(driver, { ...unbridgedOptions, mcpJsonInjection: { ...mcpJsonInjection, env: {}, startupToolIds } });
    const runGemini: typeof inherited.run = (input, options) =>
      (options?.nativeCapabilities?.userMcp === true ? inherited : unbridged).run(input, options);
    const fast = openFast?.({ lifecycle: required.lifecycle, bridge: mcpJsonInjection });
    return {
      ...bridged,
      run: (input, optional) => {
        const settled = () => onRunSettled?.(input.runId);
        const prompt = redactSecrets({ input: [runNotice?.(input.runId), input.prompt].filter(Boolean).join('\n\n') });
        if (input.agentId === fastApiId && fast) return fast({ ...input, prompt }, optional).finally(settled);
        const agent = { id: input.agentId, model: optional?.model };
        if (observeNative) runs.set(input.runId, { cwd: input.cwd, calls: new Map(), pending: new Set() });
        const run = { ...input, prompt };
        const executor = usesChatBridge(agent) ? bridged : unbridged;
        const execute = () => executor.run(run, optional);
        const dispatched = agent.id === 'antigravity' ? runGemini(run, optional)
          : startup.execute(input.runId, () => runMcp ? runMcp.start(input.runId, execute) : execute(), optional?.resumeSessionId);
        return dispatched.catch((error: unknown) => { runs.delete(input.runId); throw error; }).finally(settled);
      },
    };
  };
}

export function desktopCredentials(): ReturnType<typeof createNodeCredentialCrypto> {
  const crypto = createNodeCredentialCrypto({});
  return { ...crypto, mintToken: () => {
    const token = crypto.mintToken({});
    rememberSecret(token);
    return token;
  } };
}


function assertIsolatedClaudeArgs(args: readonly string[]) {
  if (!args.includes('--no-chrome') || args.includes('--chrome') || !args.includes('--strict-mcp-config')) {
    throw new Error('Claude Code must support --no-chrome and isolated MCP configuration to run an eval.');
  }
}

function assertEvalCapabilities(inherited: boolean, caps?: Partial<NativeCapabilities>) {
  // agy uses the owner's real HOME and the pre-approved, verified bridge.
  if (inherited) {
    if (caps?.userMcp !== true) throw new Error('Gemini evals require the approved Do It For Me tool bridge.');
  } else if (caps?.userMcp !== false || caps.userSettings !== false || caps.web !== false) {
    throw new Error('The eval engine did not confirm isolation from user MCP, settings, and native web tools.');
  }
}

function isolatedEvalBindings(bindings: DesktopAgentRuntime['bindings'], supportsRestrictedChat: (input: { id: string }) => boolean): DesktopAgentRuntime['bindings'] {
  const { defs } = bindings;
  return { ...bindings, defs: { ...defs, get: (input) => {
    const def = defs.get(input);
    // The turn policy has already refused an OpenCode model that cannot be isolated; a definition names no model.
    if (!def || !(def.id === 'opencode' || supportsRestrictedChat(def))) return null;
    return { ...def, buildArgs: (required, optional) => {
      assertEvalCapabilities(def.externalMcpInjection === 'env-passthrough', optional?.options?.nativeCapabilities);
      const args = def.buildArgs(required, optional);
      if (def.id === 'claude') assertIsolatedClaudeArgs(args);
      return args;
    } };
  } } };
}

export function hostMcpPorts(runtime: DesktopAgentRuntime, workDir: string, evaluation: boolean, requireGeminiTools: CheckGemini): AssistantHostRequired<unknown, null, ChatMessage>['mcp'] {
  return {
    launch: {
      command: process.execPath, args: [fileURLToPath(import.meta.resolve('@jini-ai/mcp/bin'))],
      env: { ELECTRON_RUN_AS_NODE: '1' },
      // DIFM's scoped bridge has no generic daemon run or agent-list routes.
      runManagement: false, agentList: false,
    },
    prepare: async ({ agentId, allowed }) => {
      if (runtime.bindings.defs.get({ id: agentId })?.externalMcpInjection !== 'env-passthrough' || !allowed) return;
      requireGeminiTools(runtime.geminiTools, await runtime.geminiTools?.status(workDir) ?? 'unreadable', evaluation);
    },
  };
}

export function hostRunPorts({ runtime, workDir, eventLog, isolateBrowser, supportsRestrictedChat, requireGeminiTools, reporter, startupSpanSink }: {
  runtime: DesktopAgentRuntime; workDir: string; eventLog: EventLog; isolateBrowser: boolean; reporter: Pick<ErrorReporter, 'record'>;
  startupSpanSink?: NonNullable<Parameters<Factory>[1]>['startupSpanSink'];
  supportsRestrictedChat: (input: { id: string }) => boolean; requireGeminiTools: CheckGemini;
}): AssistantHostRequired<unknown, null, ChatMessage>['run'] {
  const bindings = isolateBrowser ? isolatedEvalBindings(runtime.bindings, supportsRestrictedChat) : runtime.bindings;
  const agentRuntime = { ...bindings, strategies: { for: (input: Parameters<typeof bindings.strategies.for>[0]) => {
    const strategies = bindings.strategies.for(input);
    if (input.def.externalMcpInjection !== 'env-passthrough') return strategies;
    return { ...strategies, mcpBridge: { prepare: async ({ delivery }: { delivery: { kind: string } | null }) => {
      // Read-only recheck before spawn. The upstream preparation that can write
      // personal permissions runs only in the approved setup command.
      if (delivery?.kind === 'env-passthrough') requireGeminiTools(runtime.geminiTools, await runtime.geminiTools?.status(workDir) ?? 'unreadable', isolateBrowser);
    } } };
  } } };
  return {
    workDir,
    ensureDirectory: async ({ path }: { path: string }) => { await mkdir(path, { recursive: true }); },
    eventLog, executorOptions: { reporter, ...(startupSpanSink ? { startupSpanSink } : {}) },
    // Saved values are masked before Jini cuts a failure text, so a cut cannot leave part of one behind.
    lifecycleOptions: { readExactSecrets: () => knownSecretValues() },
    hostEnv: runtime.hostEnv, runtime: runtime.execution, agentRuntime,
  };
}
