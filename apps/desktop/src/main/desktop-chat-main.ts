import type { EvalBrowser } from '@difm/contracts';
import { bindChatExecutor, desktopCredentials, hostRunPorts, hostMcpPorts } from './composition/bridges/chat-adapters.ts';
import type { OperationDispatcher } from './composition/diagnostics/dispatcher.ts';
import { desktopStartupToolIds } from './chat-startup-tools.ts';
import { embeddedGuidance } from '@difm/notes-office/tools';
import { describeLearnedSkills } from './plugins/learned-skill-tool.ts';
import type { SkillLearningStore } from './plugins/skill-learning-store.ts';
import { fastApiId } from '../contracts/fast-api.ts';
import { loadFastApiExecutor } from './fast-api-executor.ts';
import type { ChatVaultKeys as FastApiKeys } from './composition/bridges/vault-chat.ts';
import { selectedSkillInstructions } from './skills/service.ts';
import type { DesktopAutoPlugins } from './plugins/auto-plugin-runs.ts';
import { bindCapabilityGuidance, bindTurnGuidance } from './plugins/auto-plugin-tools.ts';
import { desktopCatalog } from './commands/catalog.ts';
import { isStepPayload } from '@difm/chat';
import { buildCommandTools, listCommandAvailability, resolveCommandId } from './commands/mcp.ts';
import { command, type DesktopRegistry } from './commands/service.ts';
import { z } from 'zod';
import path from 'node:path';
import { toolRegistryRevision, type ToolRegistration } from '@jini-ai/core';
import { redactSecrets } from '../contracts/redaction.ts';
import type { ErrorReporter } from '@jini-ai/core/errors/reporter';
import type { EventLog, RunLifecycle } from '@jini-ai/daemon';
import { createAssistantHost, type AssistantHostRequired } from '@jini-ai/daemon/host';
import type { ChatMessage } from '@jini-ai/chat';
import { sheetGuidance } from './sheets/tools.ts';
import { scanGuidance } from '@difm/library-media/tools';
import { libraryGuidance } from '@difm/library-media/tools';
import { bindTaskRunStop, scopeDesktopTools, visibleDesktopTools } from './task-runner-host.ts';
import type { TaskService } from './tasks/service.ts';
import { pluginDiscoveryGuidance } from './plugins/tools.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import { bindAssistantBridge } from './assistant-bridge.ts';
import { bindCommandActivity, gapListDescriptor, type CommandActivity } from './command-activity.ts';
import { type ObserveEvalEvent, bindRunActivity } from './run-activity.ts';
import type { ToolActivity } from './tool-activity.ts';
import type { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, usesScopedChatMcp, type DesktopRunScope } from './desktop-agent-turn-policy.ts';
import { describeBrowserControl, exposesTabTool, supportsClaudeBrowser } from './desktop-browser-policy.ts';
import type { DesktopMemory } from './memory-wiring.ts';
import { deckGuidance } from './slides/tools.ts';
import { designGuidance } from './design/guidance.ts';
import { inspectNativeWrites, type PostWrite } from './plugins/post-write.ts';
import { desktopToolsForRun } from './memory/run.ts';
import type { BrowserCompanion } from './browser-tab/wiring.ts';
import { bindEngineStartup, type ChatStartup } from './composition/bridges/chat-startup.ts';
import { bindAinsep, type Ainsep } from './ainsep/service.ts';
import { requireGeminiTools } from './commands/gemini-tools.ts';

type ChatDiagnostics = { reporter: ErrorReporter; dispatch: OperationDispatcher };

type DesktopRuntime = Awaited<ReturnType<typeof createDesktopAgentRuntime>>;

function taskGuidance({ externalWritesAllowed }: DesktopRunScope) {
  const basics = ' For task work, invoke task.types first. Read the relevant skills and use commands to save records and drafts.';
  return externalWritesAllowed ? basics : basics + ' General external integration tools are read-only. Never submit an application. Leave submission and confirmation to the user.';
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
const readBridgeContext = (scopeOf: ScopeOf) => (input: { runId: string }) => {
  const scope = scopeOf(input);
  const route = scope?.assistantContext?.page || scope?.workspace?.page;
  return route ? { route, recordId: scope?.workspace?.recordId, changedAt: scope?.workspaceChangedAt } : undefined;
};

export type CommandRunBinding = (ports: {
  scopeOf: ScopeOf; stop: (input: { runId: string }) => void;
  externalWritesAllowed: (input: { runId: string }) => boolean;
}) => ToolRegistration;

type ToolPorts = {
  registry: DesktopRegistry; packages: PluginPackages; browser?: BrowserCompanion; autoPlugins?: DesktopAutoPlugins;
  featureGuidance?: FeatureGuidance; bindCommands: CommandRunBinding; stop: ReturnType<typeof bindTaskRunStop>;
  externalWritesAllowed: () => boolean;
  evalBrowser?: EvalBrowser;
  observeToolCatalog?: ObserveToolCatalog;
};

/** In-process fixture hook. No renderer endpoint or tool exposes this inventory. */
type ToolAvailability = { name: string; available: boolean };
export type ObserveToolCatalog = (inventory: { commands: ToolAvailability[]; mcp: ToolAvailability[] }) => void;

const externalEvalCommands = new Set(['integration.call', 'plugin.callRead', 'plugin.prepareInstall', 'plugin.install']);
const allowAinsepEvalCommand = (id: string) =>
  !/^(web|weather|feed|watch|tab|logins|messaging)\./u.test(id) && !externalEvalCommands.has(id);

function bindCommandSurface(ports: ToolPorts, scopeOf: ScopeOf) {
  if (!ports.evalBrowser) registerBrowserStatus(ports.registry);
  const render = ports.bindCommands({ scopeOf, stop: ports.stop,
    externalWritesAllowed: (input) => runAllowsExternalWrites(scopeOf(input)) && ports.externalWritesAllowed() });
  const guidance = ports.autoPlugins && bindCapabilityGuidance({ auto: ports.autoPlugins, scopeOf }).forCommand;
  const tools = buildCommandTools({ registry: ports.registry, scopeOf, installedKeywords: ports.packages.catalog.installedKeywords, guidance, keywords: ports.featureGuidance?.keywords, allowCommand: ports.evalBrowser?.ainsep ? allowAinsepEvalCommand : undefined });
  return [...scopeDesktopTools({ scopeOf, tools: [render] }), ...tools, ...(ports.browser?.tools({ scopeOf, registry: ports.registry }) ?? [])];
}

function bindDesktopTools(ports: ToolPorts & { audit: CommandActivity; ainsep: Ainsep; reporter: ErrorReporter }) {
  let lookupScope: ScopeOf = () => null;
  const registrations = ports.audit.wrap(bindCommandSurface(ports, (input) => lookupScope(input)));
  const toolIds = [...registrations.map(({ descriptor }) => descriptor.id), gapListDescriptor.id];
  const toolsInScope = (scope: DesktopRunScope | null) => {
    if (scope?.skillLearning) return [];
    const visible = visibleDesktopTools({ scope, toolIds });
    const available = visible.filter((id) => exposesTabTool(scope, id, ports.browser?.availableFor));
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
      const visible = ({ id, metadata }: ReturnType<typeof registry.list>[number]) => available.has(id) ||
        (scope?.browserControl === 'ainsep' && metadata?.mcpSource?.pluginId === 'ainsep');
      ports.observeToolCatalog?.({
        commands: listCommandAvailability(ports.registry, scope, ports.evalBrowser?.ainsep ? allowAinsepEvalCommand : undefined),
        mcp: registry.list({}).map((tool) => ({ name: tool.id, available: visible(tool) })),
      });
      return desktopCatalog({ list: () => registry.list({}).filter(visible) });
    },
    prepareRun: ports.ainsep.prepareRun,
    executorOptions: { failureReporting: { reporter: ports.reporter }, delegate: { onAuthorize: ({ tool, run }) => toolsForRun({ runId: run.id }).includes(tool.id) ? 'allow' : 'deny' },
      ...(ports.autoPlugins ? { prepareGuidance: bindCapabilityGuidance({ auto: ports.autoPlugins, scopeOf: (input) => lookupScope(input) }).forTool } : {}) },
    auditListDescription: 'List recent browser and native tool gaps in this desktop profile.',
  };
  const fastTools = ({ runId }: { runId: string }) => {
    const ids = new Set(startupToolIds({ runId }));
    return registrations.map(({ descriptor }) => descriptor).filter(({ id }) => ids.has(id));
  };
  return { tools, toolIds, startupToolIds, fastTools, scopeOf: (input: { runId: string }) => lookupScope(input) };
}

function desktopBrowserAvailability({ ainsep, browser, runtime }: { ainsep: Ainsep; browser?: BrowserCompanion; runtime: DesktopRuntime }) {
  return { ainsepConnected: ainsep.connected,
    claudeInChromeAvailable: async () => Boolean(browser?.chromeIntegration('claude') && await supportsClaudeBrowser(runtime)),
    codexBrowserAvailable: (chatId: string) => browser?.availableFor(chatId) === true,
    playwrightAvailable: () => browser?.playwrightAvailable() === true };
}

function registerBrowserStatus(registry: DesktopRegistry) {
  registry.register(command({
    id: 'browser.control_status',
    description: 'Read the browser path selected for this chat turn and why it was selected, or why none is available.',
    input: z.strictObject({}), output: z.object({ provider: z.string(), status: z.string(), reason: z.string() }), risk: 'read',
    apply: (_, caller) => caller.chatScope?.browserChat ? describeBrowserControl(caller.chatScope.browserControl ?? 'none')
      : { provider: 'none', status: 'unavailable', reason: 'Browser control is only available in interactive browser chat.' },
  }));
}

function startHost({ registry, bindCommands, runtime, workDir, appVersion, diagnostics, conversations, eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, startup, ainsep, bindFastApiExecutor, observeEvalEvent, evalBrowser, observeToolCatalog }: {
  registry: DesktopRegistry; bindCommands: CommandRunBinding; tasks: TaskService; isPdfShared?: (input: { id: string }) => boolean; memory: DesktopMemory; packages: PluginPackages; runtime: DesktopRuntime; workDir: string; appVersion: string; diagnostics: ChatDiagnostics; conversations: ChatDatabasePorts['conversations']; eventLog: EventLog;
  browser?: BrowserCompanion; fastApi?: FastApiKeys; skills?: SkillLearningStore; activity: ToolActivity; postWrite?: PostWrite;
  autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent; startup: ChatStartup; ainsep: Ainsep; bindFastApiExecutor?: Awaited<ReturnType<typeof loadFastApiExecutor>>; evalBrowser?: EvalBrowser; observeToolCatalog?: ObserveToolCatalog;
}) {
  const externalWritesAllowed = () => allowExternalWrites({ tasks });
  let lifecycle: RunLifecycle | undefined;
  const report = ({ operation, error }: { operation: string; error: unknown }) => diagnostics.reporter.record({ operation, step: operation, error });
  const stop = bindTaskRunStop({ lifecycle: () => lifecycle, report });
  const audit = bindCommandActivity({ activity, registry, report, resolveCommandId, agentForRun: (id) => activityLog.agentForRun(id) });
  const activityLog = bindRunActivity({ eventLog, activity, report, isStepPayload, observeResult: audit.observeResult,
    observeStartup: startup.observe, forgetStartup: startup.forget, observeEvalEvent,
    observePhone: (runId, payload) => scopeOf({ runId })?.phone?.recordActivity(payload) });
  const { tools, toolIds, startupToolIds, fastTools, scopeOf } = bindDesktopTools({ audit, ainsep, reporter: diagnostics.reporter, registry, bindCommands, externalWritesAllowed, packages, stop, browser, autoPlugins, featureGuidance, evalBrowser, observeToolCatalog });
  const fixture = ainsep.fixtureRuns;
  const runMcp = fixture && { ...fixture, start: (runId: string, execute: () => Promise<void>) =>
    fixture.start(scopeOf({ runId })?.browserChat === true, execute) };
  return createAssistantHost<DesktopRunScope, null, ChatMessage>({
    app: bindAssistantBridge(audit, { describe: startup.bridgeDescribe, run: diagnostics.dispatch,
      readContext: readBridgeContext(scopeOf), readRun: (input) => lifecycle?.get(input) }),
    identity: { principal: { id: 'desktop-operator', roles: ['owner'] }, contextRef: 'desktop-chat', auditWorkspaceId: 'difm' },
    run: hostRunPorts({ runtime, workDir, eventLog: activityLog.log, isolateBrowser: Boolean(evalBrowser), usesScopedChatMcp, requireGeminiTools }),
    tools,
    conversations,
    credentials: desktopCredentials(),
    mcp: hostMcpPorts(runtime, workDir, Boolean(evalBrowser), requireGeminiTools),
    turn: bindDesktopTurnPolicy({ readPath: runtime.readPath, toolIds, evalBrowser, memoryDigest: memory.digest, allowExternalWrites: externalWritesAllowed,
      browserAvailability: desktopBrowserAvailability({ ainsep, browser, runtime }),
      ...(autoPlugins ? { agentPluginGuidance: bindTurnGuidance({ auto: autoPlugins, activity }) } : {}),
      skillInstructions: (prompt, scopedTools) => selectedSkillInstructions(packages, prompt, scopedTools),
      isPdfShared, pluginGuidance: (scope) => pluginDiscoveryGuidance + describeLearnedSkills({ skills })
        + (scope.scheduled || scope.channelMessage || scope.phone ? '' : taskGuidance(scope) + (scope.browserFixture && browser ? ' ' + browser.guidance() + ' ' : '') + embeddedGuidance + (libraryGuidance + sheetGuidance + scanGuidance) + ' ' + deckGuidance + ' ' + designGuidance + (featureGuidance?.prompt ?? '')) }),
    diagnostics: {
      versions: { app: appVersion, jini: '0.7.8' },
      createReporter: () => diagnostics.reporter,
      redact: ({ text }) => redactSecrets({ input: text }),
      startFailureMessage: 'The selected agent could not start. Check its CLI installation and login.',
    },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(10_000), dispose: () => {} }) },
  }, { makeAgentExecutor: bindChatExecutor({ startupToolIds, startup, usesScopedChatMcp, runMcp,
    onRunSettled: browser?.closeTurn,
    openFast: fastApi && bindFastApiExecutor && (({ lifecycle, bridge }) => bindFastApiExecutor({ keys: fastApi, lifecycle, bridge, catalog: fastTools, report: ({ operation, error }) => { diagnostics.reporter.record({ operation, step: operation, error }); } })),
    observeNative: postWrite && ((observed, runs) => inspectNativeWrites(observed, postWrite, runs)),
    hasReplyText: activityLog.hasReplyText, onLifecycle: (value) => { lifecycle = value; } }) })
    .then((host) => {
      if (!lifecycle) throw new Error('The assistant run lifecycle is unavailable.');
      return { host: { ...host, startTurn: (...args: Parameters<typeof host.startTurn>) => startup.turn(args[0].agentId, () => host.startTurn(...args)) },
        scopeOf, finishRun: lifecycle.finish, bufferedText: activityLog.textForRun, rawReplyText: activityLog.rawTextForRun };
    });
}

export async function createDesktopChat({ registry, bindCommands, userData, appVersion, diagnostics, readyRuntime, conversations, eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, observeEvalEvent, evalBrowser, observeToolCatalog }: {
  registry: DesktopRegistry; bindCommands: CommandRunBinding; userData: string; appVersion: string; diagnostics: ChatDiagnostics; readyRuntime: Promise<DesktopRuntime>; packages: PluginPackages; tasks: TaskService; isPdfShared?: (input: { id: string }) => boolean; memory: DesktopMemory;
  conversations: ChatDatabasePorts['conversations']; eventLog: Promise<EventLog>; activity: ToolActivity; browser?: BrowserCompanion; fastApi?: FastApiKeys; skills?: SkillLearningStore; postWrite?: PostWrite;
  autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent; evalBrowser?: EvalBrowser; observeToolCatalog?: ObserveToolCatalog;
}) {
  const runtime = await readyRuntime;
  const workDir = path.join(userData, 'chat-work');
  const { geminiTools } = runtime;
  try {
    const startup = await bindEngineStartup({ bundledDir: packages.bundledDir,
      write: runtime.hostEnv['DIFM_CODEX_STARTUP_TIMING'] === '1' ? (line) => console.info(line) : undefined });
    await packages.ready;
    const ainsep = await bindAinsep({ packages, registry, appVersion, disabled: Boolean(evalBrowser && !evalBrowser.ainsep), evalRoot: evalBrowser?.ainsep?.root });
    const bindFastApiExecutor = fastApi && await loadFastApiExecutor(packages.bundledDir);
    const { host, scopeOf, finishRun, bufferedText, rawReplyText } = await startHost({ registry, bindCommands, runtime, workDir, appVersion, diagnostics, conversations, eventLog: await eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, startup, ainsep, bindFastApiExecutor, observeEvalEvent, evalBrowser, observeToolCatalog });
    return {
      host, workDir, scopeOf, finishRun, bufferedText, rawReplyText, autoPlugins, measureStartup: startup.turn,
      geminiTools, geminiToolsStatus: geminiTools && (() => geminiTools.status(workDir)), evaluation: Boolean(evalBrowser),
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
