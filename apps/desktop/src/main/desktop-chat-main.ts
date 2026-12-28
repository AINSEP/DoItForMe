import type { TurnGuidance } from './composition/turn-guidance.ts';
import { startupGaps } from './commands/startup-gaps.ts';
import { randomUUID } from 'node:crypto';
import { approvalPlan, askChoiceToolId, choiceAnswer, redactData, type EvalBrowser } from '@difm/contracts';
import { bindCliApprovalAsk, type QueueApprovalCard } from './cli-approval-ask.ts';
import { bindChatExecutor, createCliApprovals, desktopCredentials, hostRunPorts, hostMcpPorts } from './composition/bridges/chat-adapters.ts';
import type { OperationDispatcher } from './composition/diagnostics/dispatcher.ts';
import { desktopStartupToolIds, openCodeRunOptions } from '@difm/chat';
import { embeddedGuidance } from '@difm/notes-office/tools';
import { describeLearnedSkills, bindCapabilityGuidance, pluginDiscoveryGuidance } from '@difm/extensions/tools';
import {
  type SkillLearningStore, selectedSkillInstructions, type DesktopAutoPlugins, type PluginPackages,
} from './composition/bridges/extensions-adapters.ts';
import { fastApiId } from '../contracts/fast-api.ts';
import { loadFastApiExecutor } from './fast-api-executor.ts';
import type { ChatVaultKeys as FastApiKeys } from './composition/bridges/vault-chat.ts';
import { rankDesktopCommands } from './commands/catalog.ts';
import { bindCommandSurface, commandDispatchId, commandKeywords, isCommandMetaTool, listCommandAvailability, remoteCommandBinding, stdioCommandRoutes } from './commands/mcp.ts';
import { command, type DesktopRegistry } from './commands/service.ts';
import { z } from 'zod';
import path from 'node:path';
import type { ToolRegistration } from '@jini-ai/core';
import { redactSecrets } from '../contracts/redaction.ts';
import type { ErrorReporter } from '@jini-ai/core/errors/reporter';
import type { EventLog, RunLifecycle } from '@jini-ai/daemon';
import { createAssistantHost, type AssistantHostRequired } from '@jini-ai/daemon/host';
import type { ChatMessage } from '@jini-ai/chat';
import { sheetGuidance, deckGuidance } from '@difm/documents/tools';
import { scanGuidance } from '@difm/library-media/tools';
import { libraryGuidance } from '@difm/library-media/tools';
import type { TaskRunPorts } from './task-run-ports.ts';
import type { TaskService } from './composition/bridges/tasks-persistence.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import { bindAssistantBridge } from './assistant-bridge.ts';
import type { BindChatActivity, CommandActivitySink } from './chat-activity-port.ts';
import { bindTaskPlanRevision } from '@difm/tasks/tools';
import { browserTurnGrant, pluginDiscoveryGrant } from './composition/bridges/turn-grants.ts';
import type { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, isRestrictedRun, usesScopedChatMcp, type DesktopRunScope } from './desktop-agent-turn-policy.ts';
import { claudeBrowserCommand, describeBrowserControl, exposesTabTool, withdrawAinsep, supportsClaudeBrowser } from './desktop-browser-policy.ts';
import type { DesktopMemory } from './memory-wiring.ts';
import { inspectNativeWrites, type PostWrite } from './plugins/post-write.ts';
import { desktopToolsForRun } from '@difm/chat/tools';
import type { ActiveChatApproval, CliAccess } from '@difm/contracts';
import type { BrowserCompanion } from './browser-tab/wiring.ts';
import { bindEngineStartup, type ChatStartup } from './composition/bridges/chat-startup.ts';
import { bindAinsep, type Ainsep } from './ainsep/service.ts';
import { requireGeminiTools } from './commands/gemini-tools.ts';
import { canAskDesktopChoice, createDesktopAskChoice } from './desktop-ask-choice.ts';

type AgentPluginGuidance = Parameters<typeof bindDesktopTurnPolicy>[0]['agentPluginGuidance'];

type ChatDiagnostics = { startupSpanSink?: Parameters<typeof hostRunPorts>[0]['startupSpanSink']; traceEvents: (log: EventLog) => EventLog; bindToolLookup: (lookup: (id: string) => boolean) => void; reporter: ErrorReporter; dispatch: OperationDispatcher };

type DesktopRuntime = Awaited<ReturnType<typeof createDesktopAgentRuntime>>;

function taskGuidance({ externalWritesAllowed }: DesktopRunScope) {
  const basics = ' For task work, call task.types first. Read the relevant skills and use commands to save records and drafts.';
  return externalWritesAllowed ? basics : basics + ' General external integration tools are read-only. Never submit an application. Leave submission and confirmation to the user.';
}

/**
 * A task run whose type sets readOnlyExternalTools (Apply to Jobs: never submit for the person) loses external writes.
 * Plain chat keeps them; each write still asks for approval in chat. The turn policy keeps every task run read-only today.
 */
export function allowExternalWrites({ tasks }: { tasks: Pick<TaskService, 'detail' | 'types'> }) {
  return ({ task }: Pick<DesktopRunScope, 'task'> = {}) => {
    if (!task) return true;
    const { typeId } = tasks.detail({ id: task.id }).task;
    return !tasks.types.get({ id: typeId }).readOnlyExternalTools;
  };
}

function runAllowsExternalWrites(scope: DesktopRunScope | null) {
  scope?.phone?.check();
  return Boolean(scope && (scope.externalWritesAllowed || scope.scheduled || scope.channelMessage || scope.phone));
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
  featureGuidance?: FeatureGuidance; bindCommands: CommandRunBinding; stop: ReturnType<TaskRunPorts['bindStop']>; taskRuns: TaskRunPorts;
  externalWritesAllowed: (scope: Pick<DesktopRunScope, 'task'>) => boolean;
  evalBrowser?: EvalBrowser;
  observeToolCatalog?: ObserveToolCatalog;
  planRevision: ReturnType<typeof bindTaskPlanRevision>;
};

/** In-process fixture hook. No renderer endpoint or tool exposes this inventory. */
type ToolAvailability = { name: string; available: boolean };
export type ObserveToolCatalog = (inventory: { unavailable: ReturnType<typeof startupGaps>['unavailable']; commands: ToolAvailability[]; mcp: ToolAvailability[]; invalidExamples: string[]; unwordedApprovals: string[]; ranking?: Awaited<ReturnType<ReturnType<typeof bindCommandSurface>['inspectRanking']>>; conformance?: Awaited<ReturnType<ReturnType<typeof bindCommandSurface>['inspect']>> }) => void;

function bindDesktopCommandMount(ports: ToolPorts & { audit: CommandActivitySink; reporter: ErrorReporter }, scopeOf: ScopeOf) {
  if (!ports.evalBrowser) registerBrowserStatus(ports.registry);
  registerBatchReview(ports.registry, ports.planRevision);
  const render = ports.bindCommands({ scopeOf, stop: ports.stop,
    externalWritesAllowed: (input) => {
      const scope = scopeOf(input);
      return runAllowsExternalWrites(scope) && ports.externalWritesAllowed({ task: scope?.task });
    } });
  const guidance = ports.autoPlugins && bindCapabilityGuidance({ auto: ports.autoPlugins, scopeOf: (input) => pluginDiscoveryGrant(scopeOf(input)) }).forCommand;
  const keywords = () => catalogKeywords(ports);
  const surface = bindCommandSurface({ registry: ports.registry, scopeOf, guidance, report: (failure) => ports.reporter.record(failure), keywords,
    observe: ({ name, runId }) => ports.audit.observeSearch?.({ attemptId: randomUUID(), executionId: null, workspaceId: 'difm',
      runId, toolId: name, principalId: 'desktop-operator', phase: 'completed', at: new Date().toISOString() }),
    ...(process.env.DIFM_COMMAND_RANKER !== 'memory' && { catalog: (source, revision, vocabulary) => rankDesktopCommands(source, vocabulary, revision) }),
  });
  return { surface, registrations: [...ports.taskRuns.scopeTools({ scopeOf, tools: [render] }), surface.bridge,
    ...(ports.browser?.tools({ scopeOf: (input) => browserTurnGrant(scopeOf(input)), registry: ports.registry }) ?? [])] };
}

type DesktopTools = AssistantHostRequired<DesktopRunScope, null, ChatMessage>['tools'];

function catalogKeywords(ports: ToolPorts) {
  return commandKeywords(ports.registry, ports.packages.catalog.installedKeywords, ports.featureGuidance?.keywords);
}

function scopedBrowserPlugin(scope: DesktopRunScope | null) {
  if (scope?.browserControl === 'ainsep') return 'ainsep';
  if (scope?.scheduled && scope.browserControl === 'claude-in-chrome') return 'browser-tab';
}

function bindScopedCatalog(ports: ToolPorts, toolsInScope: (scope: DesktopRunScope | null) => readonly string[], surface: ReturnType<typeof bindCommandSurface>, gaps: ReturnType<typeof startupGaps>): DesktopTools['catalogFor'] {
  return async ({ registry, scope, runId }) => {
    const available = new Set(toolsInScope(scope));
    const browserPlugin = scopedBrowserPlugin(scope);
    const visible = ({ id, metadata }: ReturnType<typeof registry.list>[number]) => available.has(id) ||
      (browserPlugin !== undefined && metadata?.mcpSource?.pluginId === browserPlugin);
    ports.observeToolCatalog?.({
      unavailable: gaps.unavailable,
      ...(process.env.DIFM_COMMAND_RANKING_AUDIT && { ranking: await surface.inspectRanking(runId) }),
      ...(process.env.DIFM_COMMAND_CONFORMANCE && { conformance: await surface.inspect() }),
      invalidExamples: ports.registry.list().filter(({ id, example, uiOnly }) =>
        !uiOnly && (example === undefined || ports.registry.inputIssues(id, example))).map(({ id }) => id),
      commands: listCommandAvailability(ports.registry, scope),
      unwordedApprovals: ports.registry.unworded(),
      mcp: registry.list({}).map((tool) => ({ name: tool.id, available: visible(tool) })),
    });
    return rankDesktopCommands(() => registry.list({}).filter(visible), () => ({}));
  };
}

function bindToolsInScope(ports: Pick<ToolPorts, 'browser'>, toolIds: readonly string[]) {
  return (scope: DesktopRunScope | null) => {
    if (scope?.skillLearning) return [];
    const available = toolIds.filter((id) => id === askChoiceToolId ? canAskDesktopChoice(scope) : exposesTabTool(scope, id, ports.browser?.availableFor));
    const scoped = scope?.task ? available : desktopToolsForRun({ profile: scope?.toolProfile, toolIds: available });
    return scope ? [...new Set([...scoped, commandDispatchId])] : scoped;
  };
}

type BrowserPorts = Pick<ToolPorts, 'browser' | 'evalBrowser'> & { chromeCommand: () => Promise<string | undefined>; appVersion: string; ainsep: Ainsep };

type PrepareBrowserInput = Parameters<Ainsep['prepareRun']>[0] & { scope: DesktopRunScope | null };

/** What one run has to be told because it became known after its turn was planned. */
function runNoticeStore() {
  const notices = new Map<string, string>();
  return {
    add: (runId: string, notice?: string) => { if (notice) notices.set(runId, notice); },
    take: (runId: string) => {
      const notice = notices.get(runId);
      notices.delete(runId);
      return notice;
    },
  };
}

async function prepareAinsep(ports: BrowserPorts, input: PrepareBrowserInput, notices: ReturnType<typeof runNoticeStore>, signal?: AbortSignal) {
  const tools = await ports.ainsep.prepareRun({ ...input, scope: browserTurnGrant(input.scope) }, { signal });
  // The turn was planned before this step, so a browser that did not connect has to be taken back here.
  if (!tools && !ports.evalBrowser) notices.add(input.runId, withdrawAinsep(input.scope));
  return tools;
}

async function prepareBrowser(ports: BrowserPorts, input: PrepareBrowserInput, notices: ReturnType<typeof runNoticeStore>, signal?: AbortSignal) {
  const { scope, runId } = input;
  if (!scope?.scheduled || !scope.browserAccess || scope.browserControl !== 'claude-in-chrome') {
    return prepareAinsep(ports, input, notices, signal);
  }
  // Probe before catalog publication. Native CLI tools would bypass the tab and human-only checks.
  const command = await ports.chromeCommand();
  const prepared = command && await ports.browser?.scheduledChrome({ command, runId, appVersion: ports.appVersion,
    access: scope.browserAccess, signal });
  if (prepared) return prepared;
  scope.browserControl = await ports.browser?.playwrightAvailable() ? 'playwright' : 'none';
}

function bindDesktopTools(ports: ToolPorts & BrowserPorts & { audit: CommandActivitySink; gapToolId: string; reporter: ErrorReporter; bindToolLookup: ChatDiagnostics['bindToolLookup'] }) {
  let lookupScope: ScopeOf = () => null;
  const { surface, registrations: items } = bindDesktopCommandMount(ports, (input) => lookupScope(input));
  const choice = createDesktopAskChoice((input) => lookupScope(input));
  ports.registry.register(command({ id: 'chat.answerChoice', description: 'Deliver the operator\'s answer or dismissal to a pending in-chat choice card.\nUse when: Called by the desktop UI when the user submits or cancels an assistant_ask_choice card so the waiting choice tool receives the selected option(s), custom answer, or dismissal.\nDon\'t use when: Asking the user a question — use assistant_ask_choice instead; recording an approval decision for a command or action card — use commands.answer or action.reviewBrowser instead.\nArguments: conversationId (string of 1-80 word characters or hyphens identifying the chat), and answer with __exchangeId (required card UUID), optional __dismissed (literal true for cancel), optional choice (string, max 500 chars), optional selections (up to 20 strings, max 500 chars each), and optional customAnswer (max 4000 chars). For words the user typed in the message box instead, answer is only __typedAnswer (max 4000 chars).\nReturns: Object with delivered (true) when the answer reaches the pending choice exchange; false when typed words found no waiting card.\nSide effects: Delivers the answer to the waiting choice-card exchange and resumes its tool result; does not modify workspace data itself. Custom answer text is redacted for secrets before delivery.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent (uiOnly), INPUT on invalid arguments, Error "This choice is no longer available." if the exchange is unknown, expired, or closed, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: answer choice card, submit clarification answer, dismiss question card. Examples: "Pick the second option on that question card"; "Submit my typed answer to the assistant\'s card".',
    input: choiceAnswer, output: z.object({ delivered: z.boolean() }), risk: 'local-reversible', uiOnly: true, apply: choice.answer }));
  const registrations = ports.audit.wrap([...items, choice.registration]);
  const gaps = startupGaps(surface.surface), notices = runNoticeStore();
  const toolIds = [...registrations.map(({ descriptor }) => descriptor.id), ...surface.surface.tools.map(({ name }) => name), ports.gapToolId];
  const registeredTools = new Set(toolIds);
  ports.bindToolLookup((id) => registeredTools.has(id) || Boolean(ports.registry.describe(id)));
  const toolsInScope = bindToolsInScope(ports, toolIds);
  const toolsForRun = ({ runId }: { runId: string }) => toolsInScope(lookupScope({ runId }));
  // Browser commands are discoverable through the command bridge when needed.
  const startupToolIds = (input: { runId: string }) => desktopStartupToolIds(toolsForRun(input));
  const tools: DesktopTools = {
    build: ({ scopeOf }) => {
      lookupScope = scopeOf;
      return registrations;
    },
    // Jini requires this fallback even when catalogFor supplies every run's authoritative view.
    catalog: ({ registry }) => rankDesktopCommands(() => registry.list({}), () => ({})),
    catalogFor: bindScopedCatalog(ports, toolsInScope, surface, gaps),
    prepareRun: async (input, optional) => {
      surface.refresh();
      const prepared = await prepareBrowser(ports, input, notices, optional?.signal);
      if (!prepared) return;
      const withdraw = surface.publishPlugins(input.runId, prepared.descriptors);
      return { ...prepared, release: async (args) => { withdraw(); await prepared.release?.(args); } };
    },
    executorOptions: { failureReporting: { reporter: ports.reporter }, delegate: { onAuthorize: ({ tool, run }) => toolsForRun({ runId: run.id }).includes(tool.id) ? 'allow' : 'deny' },
      ...(ports.autoPlugins ? { prepareGuidance: bindCapabilityGuidance({ auto: ports.autoPlugins, scopeOf: (input) => pluginDiscoveryGrant(lookupScope(input)) }).forTool } : {}) },
    attemptAudit: {
      sink: { append: async (event) => { ports.audit.observeSearch?.(event); } },
      now: () => new Date().toISOString(), newAttemptId: randomUUID, readErrorId: () => undefined,
      onSinkError: (error) => { ports.reporter.record({ operation: 'admin.activity.discovery', step: 'admin.activity.discovery', error }); },
    },
    auditListDescription: 'List unavailable startup tools and recent browser and native tool gaps recorded in this desktop profile.\nUse when: Diagnosing why expected tools were unavailable at startup or reviewing recent tool discovery/execution gaps in this desktop profile.\nDon\'t use when: Checking which browser control path is currently selected — use browser.control_status instead; searching available commands to run — use command surface search instead.\nArguments: Optional pagination/filter options supported by the host audit gap list (such as limit, defaulting to 100 entries).\nReturns: Array of startup gap entries and persisted conversation tool gap records (up to limit entries).\nSide effects: None (read-only).\nFails when: Throws validation or host authorization errors if arguments are invalid or the tool is unavailable in the current run scope.\nKeywords: tool gaps, unavailable startup tools, missing tools audit. Examples: "Why were some tools unavailable at startup?"; "Show recent tool gaps in my desktop profile".',
  };
  const fastTools = ({ runId }: { runId: string }) => {
    const ids = new Set(startupToolIds({ runId }));
    return [...surface.surface.providerTools, ...registrations.map(({ descriptor }) => descriptor).filter(({ id }) => ids.has(id))];
  };
  return { gaps, takeRunNotice: notices.take, tools, toolIds, startupToolIds, fastTools,
    stdioRoutes: stdioCommandRoutes(surface, ports.registry),
    commandTools: (input: Parameters<typeof remoteCommandBinding>[0]) => surface.mcp(remoteCommandBinding(input)),
    executeCommand: (input: Parameters<typeof remoteCommandBinding>[0], request: Parameters<typeof surface.executeTool>[1]) =>
      isCommandMetaTool(request.name) ? surface.executeTool(remoteCommandBinding(input), request) : undefined,
    scopeOf: (input: { runId: string }) => lookupScope(input) };
}

function desktopBrowserAvailability({ ainsep, browser, runtime }: { ainsep: Ainsep; browser?: BrowserCompanion; runtime: DesktopRuntime }) {
  return { ainsepConnected: ainsep.connected,
    claudeInChromeAvailable: async () => Boolean(browser?.chromeIntegration('claude') && await supportsClaudeBrowser(runtime)),
    codexBrowserAvailable: (chatId: string) => browser?.availableFor(chatId) === true,
    playwrightAvailable: async () => (await browser?.playwrightAvailable()) === true };
}

function registerBatchReview(registry: DesktopRegistry, planRevision: ToolPorts['planRevision']) {
  registry.register(command({
    id: 'chat.reviewActions', risk: 'local-reversible',
    description: 'Present a single checkbox approval card in chat for up to 12 planned actions and return the approved indices.\nUse when: asking the owner to review several planned actions that spend money, delete, send, or post or publish.\nDon\'t use when: requesting approval for a single high-impact browser action — use action.reviewBrowser instead; submitting a form in the shared Chrome tab — use tab.submit instead.\nArguments: actions (array of planned action entries, each with tool ID, exact target input object, optional label, recommended boolean, and short reason for non-recommended items; total serialized JSON must be <= 18,000 chars and free of secrets).\nReturns: object with approved (array of zero-based integer indices selected by the owner); execute only those indices with their exact targets and do not retry omitted items.\nSide effects: displays a multi-action checkbox approval card in chat and waits for the owner\'s submission; does NOT execute any listed action or grant permissions itself.\nFails when: actions fails approvalPlan schema (INPUT); returns { approved: [] } without throwing if not called by an agent in chat, JSON exceeds 18,000 chars, secrets are detected, or the owner declines/cancels.\nKeywords: review planned actions, batch approval card, confirm action checklist. Example requests: "Show me a checklist to approve these 3 actions before running them"; "Ask which of these planned updates I want you to perform".',
    input: approvalPlan, output: z.strictObject({ approved: z.array(z.number().int().nonnegative()) }),
    example: { actions: [
      { tool: 'files.download', label: 'Download the selected Library file', target: { id: '00000000-0000-4000-8000-000000000001' }, recommended: true },
      { tool: 'library.delete', label: 'Move the other Library file to Trash', target: { id: '00000000-0000-0000-8000-000000000002' }, recommended: false, reason: 'This file may still be needed.' },
    ] },
    apply: async ({ actions }, { actor, chatScope, signal }) => {
      const ask = chatScope?.approveInChat;
      if (actor !== 'agent' || !signal || !ask) return { approved: [] };
      const serialized = JSON.stringify(actions);
      if (serialized.length > 18_000 || serialized !== JSON.stringify(redactData(actions))) return { approved: [] };
      let approved: number[] = [];
      const revisions = actions.map(planRevision);
      const accepted = await ask({ signal, descriptor: { id: 'chat.reviewActions', metadata: {
        title: 'Review planned actions', summary: 'Only selected actions are authorized in this chat.', actionVerb: 'Approve selected',
      } }, batch: { actions, revisions, accepted: (indices) => { approved = indices; } } });
      return { approved: accepted && !signal.aborted ? approved : [] };
    },
  }));
}

function registerBrowserStatus(registry: DesktopRegistry) {
  registry.register(command({
    id: 'browser.control_status',
    description: 'Check which browser control path is selected for the current chat turn and why, or why none is available.\nUse when: checking whether AINSEP, Claude in Chrome, Codex shared Chrome tab, or built-in Playwright is active before attempting browser actions.\nDon\'t use when: checking AINSEP companion installation links specifically — use browser.ainsep_status instead; reading a webpage — use tab.snapshot instead.\nArguments: none; pass an empty object {}.\nReturns: object with provider (string: ainsep, claude-in-chrome, codex-browser, playwright, or none), status ("selected" or "unavailable"), and reason (plain-language explanation).\nSide effects: none (read-only); does NOT launch a browser, open tabs, or prompt the user.\nFails when: unexpected fields are provided (INPUT) or called outside a browser-enabled chat (UNAVAILABLE).\nKeywords: browser control status, active browser path, check browser mode. Example requests: "Which browser can you control in this chat?"; "Why can\'t you open my Chrome tab right now?".',
    input: z.strictObject({}), output: z.object({ provider: z.string(), status: z.string(), reason: z.string() }), risk: 'read',
    apply: (_, caller) => caller.chatScope?.browserChat ? describeBrowserControl(caller.chatScope.browserControl ?? 'none')
      : { provider: 'none', status: 'unavailable', reason: 'Browser control is only available in interactive browser chat.' },
  }));
}

function surfaceAudit(audit: CommandActivitySink, routes: ReturnType<typeof stdioCommandRoutes>) {
  return { dispatch: async (input: Parameters<CommandActivitySink['dispatch']>[0]) =>
    (await routes(input.request, input.caller.runId)) ?? audit.dispatch(input) };
}

/** Whatever a run held is given back when it ends, however it ends. */
function bindRunEnd(browser?: BrowserCompanion, endComputerRun?: (runId: string) => void) {
  return (runId: string) => {
    endComputerRun?.(runId);
    return browser?.closeTurn(runId);
  };
}

type AssistantHost = Awaited<ReturnType<typeof createAssistantHost<DesktopRunScope, null, ChatMessage>>>;

function withStartup(host: AssistantHost, startup: ChatStartup): AssistantHost {
  return { ...host, startTurn: (input, options) =>
    // The turn policy sees the scope, not the options, and OpenCode's tool access depends on the model.
    startup.turn(input.agentId, () => host.startTurn(input, options?.scope ? { ...options, scope: { ...options.scope, model: options.model } } : options)) };
}

function startHost({ routing, registry, bindCommands, runtime, workDir, appVersion, diagnostics, conversations, eventLog, packages, tasks, taskRuns, isPdfShared, memory, bindActivity, agentPluginGuidance, fastApi, skills, browser, endComputerRun, postWrite, autoPlugins, featureGuidance, startup, ainsep, bindFastApiExecutor, evalBrowser, observeToolCatalog, cliAccess, approveActive, queueApprovalCard }: {
  routing: TurnGuidance; registry: DesktopRegistry; bindCommands: CommandRunBinding; cliAccess?: () => CliAccess | undefined; approveActive?: ActiveChatApproval; queueApprovalCard?: QueueApprovalCard; tasks: TaskService; taskRuns: TaskRunPorts; isPdfShared?: (input: { id: string }) => boolean; memory: DesktopMemory; packages: PluginPackages; runtime: DesktopRuntime; workDir: string; appVersion: string; diagnostics: ChatDiagnostics; conversations: ChatDatabasePorts['conversations']; eventLog: EventLog;
  browser?: BrowserCompanion; endComputerRun?: (runId: string) => void; fastApi?: FastApiKeys; skills?: SkillLearningStore; bindActivity: BindChatActivity; agentPluginGuidance?: AgentPluginGuidance; postWrite?: PostWrite;
  autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; startup: ChatStartup; ainsep: Ainsep; bindFastApiExecutor?: Awaited<ReturnType<typeof loadFastApiExecutor>>; evalBrowser?: EvalBrowser; observeToolCatalog?: ObserveToolCatalog;
}) {
  const externalWritesAllowed = allowExternalWrites({ tasks });
  let lifecycle: RunLifecycle | undefined;
  const { audit, activityLog, report, gapToolId, setUnavailable } = bindActivity({ eventLog,
    observeStartup: startup.observe, forgetStartup: startup.forget,
    observePhone: (runId, payload) => scopeOf({ runId })?.phone?.recordActivity(payload) });
  const stop = taskRuns.bindStop({ lifecycle: () => lifecycle, report });
  const { gaps, takeRunNotice, tools, toolIds, startupToolIds, fastTools, scopeOf, commandTools, executeCommand, stdioRoutes } = bindDesktopTools({ chromeCommand: () => claudeBrowserCommand(runtime), appVersion, audit, gapToolId, ainsep, reporter: diagnostics.reporter, bindToolLookup: diagnostics.bindToolLookup, registry, bindCommands, externalWritesAllowed, packages, stop, taskRuns, browser, autoPlugins, featureGuidance, evalBrowser, observeToolCatalog, planRevision: bindTaskPlanRevision(tasks) });
  setUnavailable(gaps.unavailable);
  const fixture = ainsep.fixtureRuns;
  const runMcp = fixture && { ...fixture, start: (runId: string, execute: () => Promise<void>) =>
    fixture.start(scopeOf({ runId })?.browserChat === true, execute) };
  return createAssistantHost<DesktopRunScope, null, ChatMessage>({
    app: bindAssistantBridge(surfaceAudit(audit, stdioRoutes), { describe: startup.bridgeDescribe, run: diagnostics.dispatch,
      readContext: readBridgeContext(scopeOf), readRun: (input) => lifecycle?.get(input) }),
    identity: { principal: { id: 'desktop-operator', roles: ['owner'] }, contextRef: 'desktop-chat', auditWorkspaceId: 'difm' },
    run: hostRunPorts({ runtime, workDir, eventLog: diagnostics.traceEvents(activityLog.log), isolateBrowser: Boolean(evalBrowser), usesScopedChatMcp, requireGeminiTools, reporter: diagnostics.reporter, startupSpanSink: diagnostics.startupSpanSink }),
    tools, credentials: desktopCredentials(),
    // Startup state belongs to this host. Persisting it as usage would keep resolved gaps after a restart.
    conversations: { ...conversations, listToolGaps: async (input, options) =>
      [...gaps.entries, ...await conversations.listToolGaps(input, options)].slice(0, options?.limit ?? 100) },
    mcp: hostMcpPorts(runtime, workDir, Boolean(evalBrowser), requireGeminiTools),
    turn: bindDesktopTurnPolicy({ routing, cliAccess, readPath: runtime.readPath, readLoginEnv: runtime.readLoginEnv, taskTurnPlan: taskRuns.plan, toolIds, evalBrowser, memoryDigest: memory.digest, allowExternalWrites: externalWritesAllowed,
      browserAvailability: desktopBrowserAvailability({ ainsep, browser, runtime }),
      agentPluginGuidance, skillInventory: () => describeLearnedSkills({ skills }),
      skillInstructions: (selection) => selectedSkillInstructions(packages, selection),
      isPdfShared, pluginGuidance: (scope) => pluginDiscoveryGuidance
        + (scope.scheduled || scope.channelMessage || scope.phone ? describeLearnedSkills({ skills }) : taskGuidance(scope) + (scope.browserFixture && browser ? ' ' + browser.guidance() + ' ' : '') + embeddedGuidance + (libraryGuidance + sheetGuidance + scanGuidance) + ' ' + deckGuidance + ' ' + (featureGuidance?.prompt ?? '')) }),
    diagnostics: {
      versions: { app: appVersion, jini: '0.7.17' },
      createReporter: () => diagnostics.reporter,
      redact: ({ text }) => redactSecrets({ input: text }),
      startFailureMessage: 'The selected agent could not start. Check its CLI installation and login.',
    },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(10_000), dispose: () => {} }) },
  }, { makeAgentExecutor: bindChatExecutor({ commandTools, startupToolIds, startup, usesScopedChatMcp, runMcp, approvals: approveActive && !evalBrowser ? createCliApprovals({ ask: bindCliApprovalAsk({ inChat: approveActive, queue: queueApprovalCard, phoneForRun: (runId) => scopeOf({ runId })?.phone }), restricted: (runId) => isRestrictedRun(scopeOf({ runId }), cliAccess) }) : undefined,
    onRunSettled: bindRunEnd(browser, endComputerRun), runNotice: takeRunNotice,
    openFast: fastApi && bindFastApiExecutor && (({ lifecycle, bridge }) => bindFastApiExecutor({ keys: fastApi, lifecycle, bridge, catalog: fastTools, executeCommand, report: ({ operation, error }) => { diagnostics.reporter.record({ operation, step: operation, error }); } })),
    observeNative: postWrite && ((observed, runs) => inspectNativeWrites(observed, postWrite, runs, report)),
    hasReplyText: activityLog.hasReplyText, onLifecycle: (value) => { lifecycle = value; } }) })
    .then((host) => {
      if (!lifecycle) throw new Error('The assistant run lifecycle is unavailable.');
      return { host: withStartup(host, startup),
        scopeOf, finishRun: lifecycle.finish, bufferedText: activityLog.textForRun, rawReplyText: activityLog.rawTextForRun };
    });
}

export async function createDesktopChat({ routing, registry, bindCommands, userData, appVersion, diagnostics, readyRuntime, conversations, eventLog, packages, tasks, taskRuns, isPdfShared, memory, bindActivity, agentPluginGuidance, fastApi, skills, browser, endComputerRun, postWrite, autoPlugins, featureGuidance, evalBrowser, observeToolCatalog, cliAccess, approveActive, queueApprovalCard }: {
  routing: TurnGuidance; registry: DesktopRegistry; bindCommands: CommandRunBinding; cliAccess?: () => CliAccess | undefined; approveActive?: ActiveChatApproval; queueApprovalCard?: QueueApprovalCard; userData: string; appVersion: string; diagnostics: ChatDiagnostics; readyRuntime: Promise<DesktopRuntime>; packages: PluginPackages; tasks: TaskService; taskRuns: TaskRunPorts; isPdfShared?: (input: { id: string }) => boolean; memory: DesktopMemory;
  conversations: ChatDatabasePorts['conversations']; eventLog: Promise<EventLog>; bindActivity: BindChatActivity; agentPluginGuidance?: AgentPluginGuidance; browser?: BrowserCompanion; endComputerRun?: (runId: string) => void; fastApi?: FastApiKeys; skills?: SkillLearningStore; postWrite?: PostWrite;
  autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; evalBrowser?: EvalBrowser; observeToolCatalog?: ObserveToolCatalog;
}) {
  const runtime = await readyRuntime;
  const workDir = path.join(userData, 'chat-work');
  const { geminiTools } = runtime;
  try {
    const startup = await bindEngineStartup({ bundledDir: packages.bundledDir,
      write: runtime.hostEnv['DIFM_CODEX_STARTUP_TIMING'] === '1' ? (line) => console.info(line) : undefined });
    await packages.ready;
    const ainsep = await bindAinsep({ packages, registry, appVersion, report: (error) => { diagnostics.reporter.record({ operation: 'ainsep.prepare-run', step: 'ainsep.prepare-run', error }); }, disabled: Boolean(evalBrowser && !evalBrowser.ainsep), evalRoot: evalBrowser?.ainsep?.root });
    const bindFastApiExecutor = fastApi && await loadFastApiExecutor(packages.bundledDir);
    const { host, scopeOf, finishRun, bufferedText, rawReplyText } = await startHost({ routing, cliAccess, approveActive, queueApprovalCard, registry, bindCommands, runtime, workDir, appVersion, diagnostics, conversations, eventLog: await eventLog, packages, tasks, taskRuns, isPdfShared, memory, bindActivity, agentPluginGuidance, fastApi, skills, browser, endComputerRun, postWrite, autoPlugins, featureGuidance, startup, ainsep, bindFastApiExecutor, evalBrowser, observeToolCatalog });
    return {
      host, workDir, scopeOf, finishRun, bufferedText, rawReplyText, autoPlugins, measureStartup: startup.turn,
      geminiTools, geminiToolsStatus: geminiTools && (() => geminiTools.status(workDir)), evaluation: Boolean(evalBrowser),
      supportsFastModel: fastApi?.supports,
      // An isolated OpenCode run keeps its session in a private home that is removed with the run.
      canResumeSession: (id: string, model?: string) => !openCodeRunOptions({ id, model }).openCodeIsolatedProviders
        && runtime.bindings.defs.get({ id })?.resumesSessionViaCli === true,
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
