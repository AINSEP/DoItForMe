import type { EvalBrowser } from '../contracts/ainsep-browser.ts';
import { bindFixtureBrowserRun } from './ainsep/run.ts';
import { desktopStartupToolIds } from './chat-startup-tools.ts';
import { workspaceFileGrants } from './workspace-files.ts';
import { updateRunWorkspace } from './desktop-agent-turn-policy.ts';
import { readWorkspaceContext } from '../contracts/workspace-context.ts';
import { mediaTools } from './library/media-tools.ts';
import { buildEmbeddedTools, embeddedGuidance } from './views/embedded-tools.ts';
import type { EmbeddedEditors } from './views/embedded.ts';
import { describeLearnedSkills } from './plugins/learned-skill-tool.ts';
import type { SkillLearningStore } from './plugins/skill-learning-store.ts';
import { fastApiId } from '../contracts/fast-api.ts';
import { bindFastApiExecutor } from './fast-api-executor.ts';
import type { FastApiKeys } from './fast-api-keys.ts';
import { allowChatPdf } from './pdf/access.ts';
import type { PdfSigningService } from './pdf/signing.ts';
import type { PdfApi } from '@difm/pdf';
import { selectedSkillInstructions } from './skills/service.ts';
import type { DesktopAutoPlugins } from './plugins/auto-plugin-runs.ts';
import { bindCapabilityGuidance, bindTurnGuidance, buildAutoPluginTools } from './plugins/auto-plugin-tools.ts';
import { desktopCatalog } from './commands/catalog.ts';
import { type LegacyInput, legacyCommand } from './commands/legacy.ts';
import { buildCommandTools, isInteractiveChat } from './commands/mcp.ts';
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
import { buildPdfTools } from './pdf/tools.ts';
import { buildSheetTools, sheetGuidance } from './sheets/tools.ts';
import { scanGuidance } from './ocr/tools.ts';
import { buildLibraryTools, libraryGuidance, visibleItem } from './library/tools.ts';
import type { DesktopLibrary } from './library-wiring.ts';
import type { PdfLibrary } from './pdf/library.ts';
import { bindTaskExternalReads, bindTaskRunStop, scopeDesktopTools, visibleDesktopTools } from './task-runner-host.ts';
import { buildTaskRunTools } from './task-runner-tools.ts';
import { buildTaskTools } from './tasks/tools.ts';
import type { TaskService } from './tasks/service.ts';
import { buildPluginLayerTools, buildPluginTool, pluginDiscoveryGuidance } from './plugins/tools.ts';
import type { CredentialRequests } from './plugins/credential-tool.ts';
import type { CredentialTools } from './external-mcp-elicitation.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import type { ExternalMcp } from './external-mcp.ts';
import { buildExternalMcpTools } from './external-mcp-tools.ts';
import { bindAssistantBridge } from './assistant-bridge.ts';
import { bindCommandActivity, gapListDescriptor, type CommandActivity } from './command-activity.ts';
import { type ObserveEvalEvent, bindRunActivity } from './run-activity.ts';
import type { ToolActivity } from './tool-activity.ts';
import { buildChatRenderTool } from './chat-render-tool.ts';
import { bindPublicWeb } from './adapters/public-web.ts';
import { observeReplyActivity } from './adapters/reply-activity.ts';
import { buildWebTools } from './web-tools.ts';
import type { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, usesScopedChatMcp, type DesktopRunScope } from './desktop-agent-turn-policy.ts';
import type { DesktopNotesWiring } from './notes-wiring.ts';
import type { DesktopMemory } from './memory-wiring.ts';
import { buildWorkspaceSectionTool } from './workspace-tools.ts';
import { deckGuidance } from './slides/tools.ts';
import { designGuidance } from './design/guidance.ts';
import { bindViewPlacement, buildViewTools } from './views/tools.ts';
import { registerPluginInvocationCommands } from './plugins/invoke-tool.ts';
import { registerPluginActions } from './plugins/actions.ts';
import { inspectNativeWrites, registerPluginInspection, type NativeRun, type PostWrite } from './plugins/post-write.ts';
import { desktopToolsForRun } from './memory/run.ts';
import type { bindPhoneArtifacts } from './phone-artifacts.ts';
import type { bindMessageTools } from './messaging-tools.ts';
import type { BrowserCompanion } from './browser-tab/wiring.ts';
import { bindCodexStartup } from '../features/codex-startup/main/index.ts';
import { withRunHttpMcp } from './chat-mcp-transport.ts';
import { bindAinsep, type Ainsep } from './ainsep/service.ts';
import { requireGeminiTools } from './commands/gemini-tools.ts';
import type { NativeCapabilities } from '@jini-ai/core/contracts/agents';

type CodexStartup = ReturnType<typeof bindCodexStartup>;

type PageServices = Pick<Parameters<typeof buildViewTools>[0], 'store' | 'catalog' | 'templates' | 'records'> & { openPage?: (route: string) => unknown } & {
  editors?: EmbeddedEditors; openOffice: (route: string) => unknown; officeSession: Parameters<typeof buildEmbeddedTools>[0]['officeSession'];
};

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

function bindDesktopExecutor({ startupToolIds, onLifecycle, catalog, fastApi, postWrite, hasReplyText, startup, fixtureRuns, scopeOf }: {
  startupToolIds: (input: { runId: string }) => readonly string[]; onLifecycle: (lifecycle: RunLifecycle) => void;
  catalog: Parameters<typeof bindFastApiExecutor>[0]['catalog']; fastApi?: FastApiKeys; postWrite?: PostWrite;
  hasReplyText: (id: string) => boolean;
  startup: CodexStartup;
  fixtureRuns?: ReturnType<typeof bindFixtureBrowserRun>;
  scopeOf: (input: { runId: string }) => DesktopRunScope | null;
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
    const ports = startup.ports(driver);
    const isolated = createAgentExecutor(fixtureRuns?.ports(ports) ?? ports, {
      ...unbridgedOptions, mcpJsonInjection: fixtureRuns?.injection(bridge) ?? bridge,
    });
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
        const execute = () => executor.run(run, optional);
        const dispatched = agent.id === 'antigravity' ? runGemini(run, optional)
          : startup.execute(input.runId, () => fixtureRuns
            ? fixtureRuns.start(scopeOf(input)?.browserChat === true, execute) : execute(), optional?.resumeSessionId);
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

type DesktopPdf = { api: PdfApi; library: PdfLibrary; signing?: PdfSigningService };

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

type DesktopCredentialTools = CredentialTools & { request: CredentialRequests['tool'] };

function desktopRegistrations({ packages, tasks, mcp, credentialTools, memory, extraTools, messageTools }: {
  packages: PluginPackages; tasks: TaskService; mcp: ExternalMcp; credentialTools: DesktopCredentialTools; memory: DesktopMemory; extraTools: ToolRegistration[];
  messageTools?: (ports: Pick<Parameters<typeof bindMessageTools>[0], 'externalWritesAllowed'>) => ToolRegistration[];
}) {
  const builtIns = [
    credentialTools.request,
    ...buildPluginLayerTools({ packages }), ...buildTaskTools({ tasks }), ...extraTools,
  ];
  return (ports: Pick<Parameters<typeof buildExternalMcpTools>[0], 'externalWritesAllowed' | 'taskRead' | 'phoneScope' | 'backgroundScope'> & { conversationForRun?: (id: string) => string | undefined }) =>
    [...buildExternalMcpTools({ mcp, ...ports, credentials: credentialTools }),
      ...(messageTools?.({ externalWritesAllowed: ports.externalWritesAllowed ?? (() => false) }) ?? []), ...memory.tools(ports.conversationForRun), ...builtIns];
}

function chatPdfAccess({ scope, id, pdf, library }: { scope: DesktopRunScope | null; id: string; pdf: DesktopPdf; library?: DesktopLibrary }) {
  return allowChatPdf({ scope, id, isShared: pdf.library.isShared, library: library?.library });
}

type PluginTools = Omit<Parameters<typeof registerPluginInvocationCommands>[0], 'registry' | 'place' | 'canWrite'>;

/** Paid plugin actions (image and video generation) and plugin inspections become typed registry commands. */
function registerPluginRuntimeCommands({ pluginTools, registry, library, scopeOf }: {
  pluginTools: PluginTools; registry: DesktopRegistry; library?: DesktopLibrary; scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  registerPluginInspection({ registry, packages: pluginTools.packages, call: pluginTools.call });
  if (library) registerPluginActions({ registry, packages: pluginTools.packages, call: pluginTools.call, router: pluginTools.router, credentials: pluginTools.credentials, library, scopeOf });
}

function openWorkspaceTarget(scope: DesktopRunScope | null, route: string, fallback?: (route: string) => unknown) {
  if (!scope?.openPage) return fallback?.(route);
  updateRunWorkspace(scope, readWorkspaceContext(route));
  scope.openPage(route.replace(/^#\//u, ''));
}

function chatEffectTools({ registry, scopeOf, library, views, pluginTools, externalWritesAllowed }: {
  scopeOf: (input: { runId: string }) => DesktopRunScope | null; library?: DesktopLibrary; views?: PageServices;
  registry: DesktopRegistry; pluginTools?: PluginTools; externalWritesAllowed: () => boolean;
}) {
  const read = bindPublicWeb({});
  const chatForRun = (runId: string) => scopeOf({ runId })?.libraryChatId;
  const activeViewForRun = (runId: string) => scopeOf({ runId })?.activeViewId;
  const allowedImage = (runId: string, reference: string) => {
    const chatId = chatForRun(runId);
    if (!chatId || !library) return false;
    try { return visibleItem({ library: library.library, chatId, reference, approved: workspaceFileGrants(scopeOf({ runId })) }).kind === 'image'; }
    catch { return false; }
  };
  const allowedSource = (runId: string, reference: string) => {
    if (reference.startsWith('DOC:')) return scopeOf({ runId })?.documentRefs?.includes(reference) === true;
    const chatId = chatForRun(runId);
    if (!chatId || !library) return false;
    try { return Boolean(visibleItem({ library: library.library, chatId, reference, approved: workspaceFileGrants(scopeOf({ runId })) })); }
    catch { return false; }
  };
  const viewPorts = views && { ...views, chatForRun, allowedImage, allowedSource, activeViewForRun,
    openPage: (route: string, runId: string) => openWorkspaceTarget(scopeOf({ runId }), route, views.openPage),
  };
  if (pluginTools) registerPluginRuntimeCommands({ pluginTools, registry, library, scopeOf });
  if (pluginTools) registerPluginInvocationCommands({ ...pluginTools, registry, place: viewPorts && bindViewPlacement(viewPorts),
    canWrite: (runId) => runAllowsExternalWrites(scopeOf({ runId })) && externalWritesAllowed() });
  return [
    buildChatRenderTool({
      surfaces: ({ runId }) => chatForRun(runId) ? scopeOf({ runId })?.surfaces ?? [] : undefined,
      allowedImage: ({ runId, reference }) => allowedImage(runId, reference),
    }),
    buildWorkspaceSectionTool(scopeOf),
    ...(viewPorts ? buildViewTools(viewPorts) : []),
    ...(views?.editors ? buildEmbeddedTools({ ...views, editors: views.editors, chatForRun,
      scopeForRun: (runId) => scopeOf({ runId }) ?? undefined,
      openOffice: (route, runId) => {
        const openPage = scopeOf({ runId })?.openPage;
        if (openPage) openPage(route.slice(2));
        else views.openOffice(route);
      },
    }) : []),
    ...(library ? mediaTools({ scopeOf, ...library }) : []),
    ...buildWebTools({ read, active: (input) => Boolean(scopeOf(input)?.libraryChatId),
      log: ({ runId, origin, status }) => console.info('[difm] public GET', { runId, origin, status }) }),
  ];
}

type FeatureGuidance = { prompt: string; keywords: Record<string, string> };

type ToolPorts = {
  featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent;
  evalBrowser?: EvalBrowser;
  registry: DesktopRegistry; legacyInput: LegacyInput; mcp: ExternalMcp; browser?: BrowserCompanion; phoneArtifacts?: ReturnType<typeof bindPhoneArtifacts>;
  pluginTools?: PluginTools;
  registrations: ReturnType<typeof desktopRegistrations>; externalWritesAllowed: () => boolean; pdf?: DesktopPdf; notes?: DesktopNotesWiring;
  tasks: TaskService; packages: PluginPackages; stop: ReturnType<typeof bindTaskRunStop>; library?: DesktopLibrary; views?: PageServices;
  autoPlugins?: DesktopAutoPlugins;
  libraryTools: (input: Pick<Parameters<typeof buildLibraryTools>[0], 'chatForRun' | 'approvedFiles' | 'canReadStickies'>) => ReturnType<typeof buildLibraryTools>;
};

const externalEvalCommands = new Set(['integration.call', 'plugin.callRead', 'plugin.prepareInstall', 'plugin.install']);
const allowAinsepEvalCommand = (id: string) =>
  !/^(web|weather|feed|watch|tab|logins|messaging)\./u.test(id) && !externalEvalCommands.has(id);

function domainTools({ registry, pluginTools, registrations, externalWritesAllowed, pdf, notes, libraryTools, tasks, packages, stop, library, views, phoneArtifacts, autoPlugins, scopeOf }: ToolPorts & {
  scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  const chatForRun = ({ runId }: { runId: string }) => scopeOf({ runId })?.libraryChatId;
  const phone = phoneArtifacts?.tool((runId) => scopeOf({ runId })?.phone);
  return [
    ...chatEffectTools({ registry, scopeOf, library, views, pluginTools, externalWritesAllowed }),
    buildPluginTool({ packages, scopeOf }),
    ...(autoPlugins ? buildAutoPluginTools({ auto: autoPlugins, scopeOf }) : []),
    ...(phone ? [phone] : []),
    ...registrations({ externalWritesAllowed: ({ runId }) => runAllowsExternalWrites(scopeOf({ runId })) && externalWritesAllowed(),
      backgroundScope: ({ runId }) => {
        const scope = scopeOf({ runId });
        return Boolean(scope?.scheduled || scope?.channelMessage);
      },
      phoneScope: (input) => scopeOf(input)?.phone,
      taskRead: bindTaskExternalReads({ scopeOf, runner: tasks.runner }), conversationForRun: (runId) => chatForRun({ runId }) }),
    ...libraryTools({ chatForRun, approvedFiles: (input) => workspaceFileGrants(scopeOf(input)),
      canReadStickies: (runId) => isInteractiveChat(scopeOf({ runId })) }),
    ...(notes?.buildTools({ scopeOf }) ?? []),
    ...(pdf ? buildPdfTools({ ...pdf, chatForRun, allowed: ({ runId, id }) => chatPdfAccess({ scope: scopeOf({ runId }), id, pdf, library }) }) : []),
    ...buildTaskRunTools({ tasks, packages, taskScope: (input) => scopeOf(input)?.task, stop }),
  ];
}

function bindCommandSurface(ports: ToolPorts, scopeOf: Parameters<typeof domainTools>[0]['scopeOf']) {
  const [render, ...domain] = domainTools({ ...ports, scopeOf });
  for (const tool of domain) {
    const definition = legacyCommand(tool, ports.mcp, ports.legacyInput, ports.pluginTools?.router);
    if (definition) ports.registry.register(definition);
  }
  const guidance = ports.autoPlugins && bindCapabilityGuidance({ auto: ports.autoPlugins, scopeOf }).forCommand;
  const tools = buildCommandTools({ registry: ports.registry, scopeOf, installedKeywords: ports.packages.catalog.installedKeywords,
    guidance, keywords: ports.featureGuidance?.keywords, allowCommand: ports.evalBrowser?.ainsep ? allowAinsepEvalCommand : undefined });
  return [...(render ? scopeDesktopTools({ scopeOf, tools: [render] }) : []), ...tools, ...(ports.browser?.tools({ scopeOf, registry: ports.registry }) ?? [])];
}

function bindDesktopTools(ports: ToolPorts & { audit: CommandActivity; ainsep: Ainsep }) {
  let lookupScope: Parameters<typeof domainTools>[0]['scopeOf'] = () => null;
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

type MessageTools = Parameters<typeof desktopRegistrations>[0]['messageTools'];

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

function startHost({ registry, legacyInput, runtime, workDir, appVersion, conversations, eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, extraTools, views, messageTools, activity, fastApi, skills, phoneArtifacts, browser, pluginTools, postWrite, autoPlugins, featureGuidance, startup, ainsep, observeEvalEvent, evalBrowser }: {
  registry: DesktopRegistry; legacyInput: LegacyInput; tasks: TaskService; credentialTools: DesktopCredentialTools; mcp: ExternalMcp; pdf?: DesktopPdf; memory: DesktopMemory; notes?: DesktopNotesWiring; library?: DesktopLibrary; views?: PageServices; extraTools: ToolRegistration[]; packages: PluginPackages; runtime: DesktopRuntime; workDir: string; appVersion: string; conversations: ChatDatabasePorts['conversations']; eventLog: EventLog;
  messageTools?: MessageTools; phoneArtifacts?: ReturnType<typeof bindPhoneArtifacts>; browser?: BrowserCompanion; fastApi?: FastApiKeys; skills?: SkillLearningStore; activity: ToolActivity; postWrite?: PostWrite;
  pluginTools?: PluginTools; autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent; startup: CodexStartup; ainsep: Ainsep; evalBrowser?: EvalBrowser;
}) {
  const externalWritesAllowed = () => allowExternalWrites({ tasks });
  const registrations = desktopRegistrations({ mcp, packages, tasks, memory, credentialTools, extraTools, messageTools });
  const libraryTools = (access: Pick<Parameters<typeof buildLibraryTools>[0], 'chatForRun' | 'approvedFiles' | 'canReadStickies'>) =>
    library ? [...buildLibraryTools({ ...library, tasks, packages, stickies: notes?.stickies, ...access }), ...buildSheetTools({ ...library, ...access })] : [];
  let lifecycle: RunLifecycle | undefined;
  const stop = bindTaskRunStop({ lifecycle: () => lifecycle });
  const audit = bindCommandActivity({ activity, registry, agentForRun: (id) => activityLog.agentForRun(id) });
  const activityLog = bindRunActivity({ eventLog, activity, observeResult: audit.observeResult,
    observeStartup: startup.observe, forgetStartup: startup.forget, observeEvalEvent,
    observePhone: (runId, payload) => scopeOf({ runId })?.phone?.recordActivity(payload) });
  const { tools, toolIds, startupToolIds, fastTools, scopeOf } = bindDesktopTools({ audit, ainsep, registry, legacyInput, mcp, registrations, externalWritesAllowed, pdf, notes, libraryTools, tasks, packages, stop, library, views, phoneArtifacts, browser, pluginTools, autoPlugins, featureGuidance, evalBrowser });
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
      isPdfShared: pdf?.library.isShared, pluginGuidance: (scope) => pluginDiscoveryGuidance + describeLearnedSkills({ skills })
        + (scope.scheduled || scope.channelMessage || scope.phone ? '' : taskGuidance(scope) + (scope.browserFixture && browser ? ' ' + browser.guidance() + ' ' : '') + embeddedGuidance + (library ? libraryGuidance + sheetGuidance + scanGuidance : '') + ' ' + deckGuidance + ' ' + designGuidance + (featureGuidance?.prompt ?? '')) }),
    diagnostics: {
      versions: { app: appVersion, jini: '0.7.6' },
      createReporter: desktopReporter,
      redact: ({ text }) => redactSecrets({ input: text }),
      startFailureMessage: 'The selected agent could not start. Check its CLI installation and login.',
    },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(10_000), dispose: () => {} }) },
  }, { makeAgentExecutor: bindDesktopExecutor({ startupToolIds, fastApi, postWrite, catalog: fastTools, startup, scopeOf,
    fixtureRuns: evalBrowser?.ainsep ? bindFixtureBrowserRun(ainsep) : undefined,
    hasReplyText: activityLog.hasReplyText, onLifecycle: (value) => { lifecycle = value; } }) })
    .then((host) => {
      if (!lifecycle) throw new Error('The assistant run lifecycle is unavailable.');
      return { host: { ...host, startTurn: (...args: Parameters<typeof host.startTurn>) => startup.turn(args[0].agentId, () => host.startTurn(...args)) },
        scopeOf, finishRun: lifecycle.finish, bufferedText: activityLog.textForRun, rawReplyText: activityLog.rawTextForRun };
    });
}

export async function createDesktopChat({ registry, legacyInput, userData, appVersion, readyRuntime, conversations, eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, views, extraTools = [], messageTools, activity, fastApi, skills, phoneArtifacts, browser, pluginTools, postWrite, autoPlugins, featureGuidance, observeEvalEvent, evalBrowser }: {
  registry: DesktopRegistry; legacyInput: LegacyInput; userData: string; appVersion: string; readyRuntime: Promise<DesktopRuntime>; mcp: ExternalMcp; packages: PluginPackages; tasks: TaskService; credentialTools: DesktopCredentialTools; pdf?: DesktopPdf; memory: DesktopMemory; notes?: DesktopNotesWiring; library?: DesktopLibrary;
  conversations: ChatDatabasePorts['conversations']; eventLog: Promise<EventLog>; activity: ToolActivity; views?: PageServices; extraTools?: ToolRegistration[]; messageTools?: MessageTools; phoneArtifacts?: ReturnType<typeof bindPhoneArtifacts>; browser?: BrowserCompanion; fastApi?: FastApiKeys; skills?: SkillLearningStore; postWrite?: PostWrite;
  pluginTools?: PluginTools; autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent; evalBrowser?: EvalBrowser;
}) {
  const runtime = await readyRuntime;
  const workDir = path.join(userData, 'chat-work');
  const { geminiTools } = runtime;
  const startup = bindCodexStartup({ now: () => performance.now(),
    write: runtime.hostEnv['DIFM_CODEX_STARTUP_TIMING'] === '1' ? (line) => console.info(line) : undefined });
  try {
    await packages.ready;
    const ainsep = bindAinsep({ packages, registry, appVersion, disabled: Boolean(evalBrowser && !evalBrowser.ainsep), evalRoot: evalBrowser?.ainsep?.root });
    const { host, scopeOf, finishRun, bufferedText, rawReplyText } = await startHost({ registry, legacyInput, runtime, workDir, appVersion, conversations, eventLog: await eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, extraTools, views, messageTools, activity, fastApi, skills, phoneArtifacts, browser, pluginTools, postWrite, autoPlugins, featureGuidance, startup, ainsep, observeEvalEvent, evalBrowser });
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
