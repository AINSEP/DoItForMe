import { desktopStartupToolIds } from './chat-startup-tools.ts';
import { embeddedGuidance } from './views/embedded-tools.ts';
import { describeLearnedSkills } from './plugins/learned-skill-tool.ts';
import type { SkillLearningStore } from './plugins/skill-learning-store.ts';
import { fastApiId } from '../contracts/fast-api.ts';
import { bindFastApiExecutor } from './fast-api-executor.ts';
import type { FastApiKeys } from './fast-api-keys.ts';
import { selectedSkillInstructions } from './skills/service.ts';
import type { DesktopAutoPlugins } from './plugins/auto-plugin-runs.ts';
import { bindCapabilityGuidance, bindTurnGuidance } from './plugins/auto-plugin-tools.ts';
import { desktopCatalog } from './commands/catalog.ts';
import { buildCommandTools } from './commands/mcp.ts';
import type { DesktopRegistry } from './commands/service.ts';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toolRegistryRevision, type ToolRegistration } from '@jini-ai/core';
import { redactError, redactSecrets, rememberSecret } from '../contracts/redaction.ts';
import { createErrorCatalog } from '@jini-ai/core/errors/catalog';
import { mintToolErrorId } from '@jini-ai/core/errors/error-id';
import { createErrorReporter, type ErrorReporterPorts } from '@jini-ai/core/errors/reporter';
import { createAgentExecutor, type EventLog, type RunLifecycle } from '@jini-ai/daemon';
import { createAssistantHost, type AssistantHostRequired } from '@jini-ai/daemon/host';
import { createNodeCredentialCrypto } from '@jini-ai/daemon/run-credentials';
import { createSystemClock } from '@jini-ai/platform/system';
import type { ChatMessage } from '@jini-ai/chat';
import { sheetGuidance } from './sheets/tools.ts';
import { scanGuidance } from './ocr/tools.ts';
import { libraryGuidance } from './library/tools.ts';
import { bindTaskRunStop, scopeDesktopTools, visibleDesktopTools } from './task-runner-host.ts';
import type { TaskService } from './tasks/service.ts';
import { pluginDiscoveryGuidance } from './plugins/tools.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import { bindAssistantBridge } from './assistant-bridge.ts';
import { bindCommandActivity, gapListDescriptor, type CommandActivity } from './command-activity.ts';
import { type ObserveEvalEvent, bindRunActivity } from './run-activity.ts';
import type { ToolActivity } from './tool-activity.ts';
import { observeReplyActivity } from './adapters/reply-activity.ts';
import type { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, usesScopedChatMcp, type DesktopRunScope } from './desktop-agent-turn-policy.ts';
import type { DesktopMemory } from './memory-wiring.ts';
import { deckGuidance } from './slides/tools.ts';
import { designGuidance } from './design/guidance.ts';
import { inspectNativeWrites, type NativeRun, type PostWrite } from './plugins/post-write.ts';
import { desktopToolsForRun } from './memory/run.ts';
import type { BrowserCompanion } from './browser-tab/wiring.ts';
import { bindCodexStartup } from '../features/codex-startup/main/index.ts';
import { withRunHttpMcp } from './chat-mcp-transport.ts';
import { bindAinsep, type Ainsep } from './ainsep/service.ts';
import { requireGeminiTools } from './commands/gemini-tools.ts';
import type { NativeCapabilities } from '@jini-ai/core/contracts/agents';

type CodexStartup = ReturnType<typeof bindCodexStartup>;

function desktopReporter({ versions }: Pick<ErrorReporterPorts, 'versions'>) {
  return createErrorReporter({
    versions,
    ids: { newId: () => mintToolErrorId({ randomHex: ({ bytes }) => randomBytes(bytes).toString('hex') }) },
    clock: createSystemClock(),
    logger: { error: (error) => console.error(redactError(error)), warn: (error) => console.warn(redactError(error)) },
    observability: { reportError: () => {} },
    catalog: createErrorCatalog({ sentences: [], scopes: [] }),
  });
}

function bindDesktopExecutor({ startupToolIds, onLifecycle, catalog, fastApi, postWrite, hasReplyText, startup }: {
  startupToolIds: (input: { runId: string }) => readonly string[]; onLifecycle: (lifecycle: RunLifecycle) => void;
  catalog: Parameters<typeof bindFastApiExecutor>[0]['catalog']; fastApi?: FastApiKeys; postWrite?: PostWrite;
  hasReplyText: (id: string) => boolean;
  startup: CodexStartup;
}): typeof createAgentExecutor {
  return (required, options = {}) => {
    onLifecycle(required.lifecycle);
    const runs = new Map<string, NativeRun>();
    const observed = observeReplyActivity(required.lifecycle, hasReplyText);
    const driver = { ...required, lifecycle: postWrite ? inspectNativeWrites(observed, postWrite, runs) : observed };
    const { mcpJsonInjection, ...unbridgedOptions } = options;
    if (!mcpJsonInjection) throw new Error('The assistant requires staged CLI configuration.');
    const unbridged = createAgentExecutor(startup.ports(driver), unbridgedOptions);
    const bridge = startup.bridge(withRunHttpMcp({ ...mcpJsonInjection, startupToolIds }));
    const isolated = createAgentExecutor(startup.ports(driver), { ...unbridgedOptions, mcpJsonInjection: bridge });
    // agy receives only its run key through the existing, verified Jini bridge.
    const inherited = createAgentExecutor(driver, { ...unbridgedOptions, mcpJsonInjection: { ...mcpJsonInjection, env: {}, startupToolIds } });
    const runGemini: typeof inherited.run = (input, options) =>
      (options?.nativeCapabilities?.userMcp === true ? inherited : unbridged).run(input, options);
    const fast = fastApi && bindFastApiExecutor({ keys: fastApi, lifecycle: required.lifecycle, bridge: mcpJsonInjection, catalog });
    return {
      ...isolated,
      run: (input, optional) => {
        if (input.agentId === fastApiId && fast) return fast({ ...input, prompt: redactSecrets({ input: input.prompt }) }, optional);
        const agent = { id: input.agentId };
        if (postWrite) runs.set(input.runId, { cwd: input.cwd, calls: new Map(), pending: new Set() });
        const run = { ...input, prompt: redactSecrets({ input: input.prompt }) };
        const executor = usesScopedChatMcp(agent) ? isolated : unbridged;
        const dispatched = agent.id === 'antigravity' ? runGemini(run, optional)
          : startup.execute(input.runId, () => executor.run(run, optional), optional?.resumeSessionId);
        return dispatched.catch((error: unknown) => { runs.delete(input.runId); throw error; });
      },
    };
  };
}

function desktopCredentials() {
  const crypto = createNodeCredentialCrypto({});
  return { ...crypto, mintToken: () => {
    const token = crypto.mintToken({});
    rememberSecret(token);
    return token;
  } };
}


type DesktopRuntime = Awaited<ReturnType<typeof createDesktopAgentRuntime>>;

function taskGuidance({ externalWritesAllowed }: DesktopRunScope) {
  const basics = ' For task work, invoke task.types first. Read the relevant skills and use commands to save records and drafts.';
  return externalWritesAllowed ? basics : basics + ' External tools are read-only. Never submit an application. Leave submission and confirmation to the user.';
}

export function allowExternalWrites({ tasks }: { tasks: TaskService }) {
  return !tasks.types.list().some(({ enabled, readOnlyExternalTools }) => enabled && readOnlyExternalTools);
}

function runAllowsExternalWrites(scope: DesktopRunScope | null) {
  scope?.phone?.check();
  return Boolean(scope && (scope.externalWritesAllowed || scope.scheduled || scope.channelMessage || scope.phone));
}

function exposedToolProfile(scope: DesktopRunScope | null) {
  const profile = scope?.toolProfile;
  return profile === 'full' && (scope?.scheduled || scope?.channelMessage) ? 'phone' : profile;
}

type FeatureGuidance = { prompt: string; keywords: Record<string, string> };
type ScopeOf = (input: { runId: string }) => DesktopRunScope | null;

export type CommandRunBinding = (ports: {
  scopeOf: ScopeOf; stop: (input: { runId: string }) => void;
  externalWritesAllowed: (input: { runId: string }) => boolean;
}) => ToolRegistration;

type ToolPorts = {
  registry: DesktopRegistry; packages: PluginPackages; browser?: BrowserCompanion; autoPlugins?: DesktopAutoPlugins;
  featureGuidance?: FeatureGuidance; bindCommands: CommandRunBinding; stop: ReturnType<typeof bindTaskRunStop>;
  externalWritesAllowed: () => boolean;
};

function bindCommandSurface(ports: ToolPorts, scopeOf: ScopeOf) {
  const render = ports.bindCommands({ scopeOf, stop: ports.stop,
    externalWritesAllowed: (input) => runAllowsExternalWrites(scopeOf(input)) && ports.externalWritesAllowed() });
  const guidance = ports.autoPlugins && bindCapabilityGuidance({ auto: ports.autoPlugins, scopeOf }).forCommand;
  const tools = buildCommandTools({ registry: ports.registry, scopeOf, installedKeywords: ports.packages.catalog.installedKeywords, guidance, keywords: ports.featureGuidance?.keywords });
  return [...scopeDesktopTools({ scopeOf, tools: [render] }), ...tools, ...(ports.browser?.tools({ scopeOf, registry: ports.registry }) ?? [])];
}

function bindDesktopTools(ports: ToolPorts & { audit: CommandActivity; ainsep: Ainsep }) {
  let lookupScope: ScopeOf = () => null;
  const registrations = ports.audit.wrap(bindCommandSurface(ports, (input) => lookupScope(input)));
  const toolIds = [...registrations.map(({ descriptor }) => descriptor.id), gapListDescriptor.id];
  const toolsInScope = (scope: DesktopRunScope | null) => {
    if (scope?.skillLearning) return [];
    const visible = visibleDesktopTools({ scope, toolIds });
    const available = scope?.browserFixture && ports.browser?.enabled() ? visible : visible.filter((id) => !id.startsWith('tab.'));
    if (scope?.task) return available;
    return desktopToolsForRun({ profile: exposedToolProfile(scope), toolIds: available });
  };
  const toolsForRun = ({ runId }: { runId: string }) => toolsInScope(lookupScope({ runId }));
  // Browser commands are discoverable through the command bridge when needed.
  const startupToolIds = (input: { runId: string }) => desktopStartupToolIds(toolsForRun(input));
  const tools: AssistantHostRequired<DesktopRunScope, null, ChatMessage>['tools'] = {
    build: ({ scopeOf }) => {
      lookupScope = scopeOf;
      return registrations;
    },
    catalog: ({ registry }) => desktopCatalog({ list: () => registry.list({}), revision: () => toolRegistryRevision({ registry }) }),
    catalogFor: ({ registry, scope }) => {
      const available = new Set(toolsInScope(scope));
      return desktopCatalog({ list: () => registry.list({}).filter(({ id, metadata }) => available.has(id) || metadata?.mcpSource?.pluginId === 'ainsep') });
    },
    prepareRun: ports.ainsep.prepareRun,
    executorOptions: { delegate: { onAuthorize: ({ tool, run }) => toolsForRun({ runId: run.id }).includes(tool.id) ? 'allow' : 'deny' },
      ...(ports.autoPlugins ? { prepareGuidance: bindCapabilityGuidance({ auto: ports.autoPlugins, scopeOf: (input) => lookupScope(input) }).forTool } : {}) },
    auditListDescription: 'List recent browser and native tool gaps in this desktop profile.',
  };
  const fastTools = ({ runId }: { runId: string }) => {
    const ids = new Set(startupToolIds({ runId }));
    return registrations.map(({ descriptor }) => descriptor).filter(({ id }) => ids.has(id));
  };
  return { tools, toolIds, startupToolIds, fastTools, scopeOf: (input: { runId: string }) => lookupScope(input) };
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

function isolatedEvalBindings(bindings: DesktopRuntime['bindings']): DesktopRuntime['bindings'] {
  const { defs } = bindings;
  return { ...bindings, defs: { ...defs, get: (input) => {
    const def = defs.get(input);
    if (!def || !usesScopedChatMcp(def)) return null;
    return { ...def, buildArgs: (required, optional) => {
      assertEvalCapabilities(def.externalMcpInjection === 'env-passthrough', optional?.options?.nativeCapabilities);
      const args = def.buildArgs(required, optional);
      if (def.id === 'claude') assertIsolatedClaudeArgs(args);
      return args;
    } };
  } } };
}

function hostMcpPorts(runtime: DesktopRuntime, workDir: string, evaluation: boolean): AssistantHostRequired<DesktopRunScope, null, ChatMessage>['mcp'] {
  return {
    launch: {
      command: process.execPath, args: [fileURLToPath(import.meta.resolve('@jini-ai/mcp/bin'))],
      env: { ELECTRON_RUN_AS_NODE: '1' },
    },
    prepare: async ({ agentId, allowed }) => {
      if (runtime.bindings.defs.get({ id: agentId })?.externalMcpInjection !== 'env-passthrough' || !allowed) return;
      requireGeminiTools(await runtime.geminiTools?.status(workDir) ?? 'unreadable', evaluation);
    },
  };
}

function hostRunPorts({ runtime, workDir, eventLog, isolateBrowser }: {
  runtime: DesktopRuntime; workDir: string; eventLog: EventLog; isolateBrowser: boolean;
}) {
  const bindings = isolateBrowser ? isolatedEvalBindings(runtime.bindings) : runtime.bindings;
  const agentRuntime = { ...bindings, strategies: { for: (input: Parameters<typeof bindings.strategies.for>[0]) => {
    const strategies = bindings.strategies.for(input);
    if (input.def.externalMcpInjection !== 'env-passthrough') return strategies;
    return { ...strategies, mcpBridge: { prepare: async ({ delivery }: { delivery: { kind: string } | null }) => {
      // Read-only recheck before spawn. The upstream preparation that can write
      // personal permissions runs only in the approved setup command.
      if (delivery?.kind === 'env-passthrough') requireGeminiTools(await runtime.geminiTools?.status(workDir) ?? 'unreadable', isolateBrowser);
    } } };
  } } };
  return {
    workDir,
    ensureDirectory: async ({ path }: { path: string }) => { await mkdir(path, { recursive: true }); },
    eventLog, lifecycleOptions: {}, executorOptions: {},
    hostEnv: runtime.hostEnv, runtime: runtime.execution, agentRuntime,
  };
}

function startHost({ registry, bindCommands, runtime, workDir, appVersion, conversations, eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, startup, ainsep, observeEvalEvent, evalBrowser }: {
  registry: DesktopRegistry; bindCommands: CommandRunBinding; tasks: TaskService; isPdfShared?: (input: { id: string }) => boolean; memory: DesktopMemory; packages: PluginPackages; runtime: DesktopRuntime; workDir: string; appVersion: string; conversations: ChatDatabasePorts['conversations']; eventLog: EventLog;
  browser?: BrowserCompanion; fastApi?: FastApiKeys; skills?: SkillLearningStore; activity: ToolActivity; postWrite?: PostWrite;
  autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent; startup: CodexStartup; ainsep: Ainsep; evalBrowser?: { origin?: string };
}) {
  const externalWritesAllowed = () => allowExternalWrites({ tasks });
  let lifecycle: RunLifecycle | undefined;
  const stop = bindTaskRunStop({ lifecycle: () => lifecycle });
  const audit = bindCommandActivity({ activity, registry, agentForRun: (id) => activityLog.agentForRun(id) });
  const activityLog = bindRunActivity({ eventLog, activity, observeResult: audit.observeResult,
    observeStartup: startup.observe, forgetStartup: startup.forget, observeEvalEvent,
    observePhone: (runId, payload) => scopeOf({ runId })?.phone?.recordActivity(payload) });
  const { tools, toolIds, startupToolIds, fastTools, scopeOf } = bindDesktopTools({ audit, ainsep, registry, bindCommands, externalWritesAllowed, packages, stop, browser, autoPlugins, featureGuidance });
  return createAssistantHost<DesktopRunScope, null, ChatMessage>({
    app: bindAssistantBridge(audit, startup.bridgeDescribe),
    identity: { principal: { id: 'desktop-operator', roles: ['owner'] }, contextRef: 'desktop-chat', auditWorkspaceId: 'difm' },
    run: hostRunPorts({ runtime, workDir, eventLog: activityLog.log, isolateBrowser: Boolean(evalBrowser) }),
    tools,
    conversations,
    credentials: desktopCredentials(),
    mcp: hostMcpPorts(runtime, workDir, Boolean(evalBrowser)),
    turn: bindDesktopTurnPolicy({ readPath: runtime.readPath, toolIds, evalBrowser, memoryDigest: memory.digest, allowExternalWrites: externalWritesAllowed,
      ...(autoPlugins ? { agentPluginGuidance: bindTurnGuidance({ auto: autoPlugins, activity }) } : {}),
      skillInstructions: (prompt, scopedTools) => selectedSkillInstructions(packages, prompt, scopedTools),
      isPdfShared, pluginGuidance: (scope) => pluginDiscoveryGuidance + describeLearnedSkills({ skills })
        + (scope.scheduled || scope.channelMessage || scope.phone ? '' : taskGuidance(scope) + (scope.browserFixture && browser ? ' ' + browser.guidance() + ' ' : '') + embeddedGuidance + (libraryGuidance + sheetGuidance + scanGuidance) + ' ' + deckGuidance + ' ' + designGuidance + (featureGuidance?.prompt ?? '')) }),
    diagnostics: {
      versions: { app: appVersion, jini: '0.7.6' },
      createReporter: desktopReporter,
      redact: ({ text }) => redactSecrets({ input: text }),
      startFailureMessage: 'The selected agent could not start. Check its CLI installation and login.',
    },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(10_000), dispose: () => {} }) },
  }, { makeAgentExecutor: bindDesktopExecutor({ startupToolIds, fastApi, postWrite, catalog: fastTools, startup,
    hasReplyText: activityLog.hasReplyText, onLifecycle: (value) => { lifecycle = value; } }) })
    .then((host) => {
      if (!lifecycle) throw new Error('The assistant run lifecycle is unavailable.');
      return { host: { ...host, startTurn: (...args: Parameters<typeof host.startTurn>) => startup.turn(args[0].agentId, () => host.startTurn(...args)) },
        scopeOf, finishRun: lifecycle.finish, bufferedText: activityLog.textForRun, rawReplyText: activityLog.rawTextForRun };
    });
}

export async function createDesktopChat({ registry, bindCommands, userData, appVersion, readyRuntime, conversations, eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, observeEvalEvent, evalBrowser }: {
  registry: DesktopRegistry; bindCommands: CommandRunBinding; userData: string; appVersion: string; readyRuntime: Promise<DesktopRuntime>; packages: PluginPackages; tasks: TaskService; isPdfShared?: (input: { id: string }) => boolean; memory: DesktopMemory;
  conversations: ChatDatabasePorts['conversations']; eventLog: Promise<EventLog>; activity: ToolActivity; browser?: BrowserCompanion; fastApi?: FastApiKeys; skills?: SkillLearningStore; postWrite?: PostWrite;
  autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent; evalBrowser?: { origin?: string };
}) {
  const runtime = await readyRuntime;
  const workDir = path.join(userData, 'chat-work');
  const { geminiTools } = runtime;
  const startup = bindCodexStartup({ now: () => performance.now(),
    write: runtime.hostEnv['DIFM_CODEX_STARTUP_TIMING'] === '1' ? (line) => console.info(line) : undefined });
  try {
    await packages.ready;
    const ainsep = bindAinsep({ packages, registry, appVersion, disabled: Boolean(evalBrowser) });
    const { host, scopeOf, finishRun, bufferedText, rawReplyText } = await startHost({ registry, bindCommands, runtime, workDir, appVersion, conversations, eventLog: await eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, startup, ainsep, observeEvalEvent, evalBrowser });
    return {
      host, workDir, scopeOf, finishRun, bufferedText, rawReplyText, autoPlugins, measureStartup: startup.turn,
      geminiToolsStatus: geminiTools && (() => geminiTools.status(workDir)), evaluation: Boolean(evalBrowser),
      supportsFastModel: fastApi?.supports,
      canResumeSession: (id: string) => runtime.bindings.defs.get({ id })?.resumesSessionViaCli === true,
      isAgentInstalled: ({ id }: { id: string }) => id === fastApiId ? fastApi?.supports() === true : runtime.isAgentInstalled({ id }),
      close: async () => {
        try { await host.close({}); } finally { await runtime.dispose(); }
      },
    };
  } catch (error) {
    await runtime.dispose();
    throw error;
  }
}

export type DesktopChat = Awaited<ReturnType<typeof createDesktopChat>>;
