import { mediaTools } from './library/media-tools.ts';
import { buildEmbeddedTools, embeddedGuidance } from './views/embedded-tools.ts';
import type { EmbeddedEditors } from './views/embedded.ts';
import type { PdfApi } from '@difm/pdf';
import { selectedSkillInstructions } from './skills/service.ts';
import { desktopCatalog } from './commands/catalog.ts';
import { legacyCommand } from './commands/legacy.ts';
import { buildCommandTools } from './commands/mcp.ts';
import type { DesktopRegistry } from './commands/service.ts';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redactSecrets, type ToolRegistration } from '@jini-ai/core';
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
import { buildLibraryTools, libraryGuidance, visibleItem } from './library/tools.ts';
import type { DesktopLibrary } from './library-wiring.ts';
import type { PdfLibrary } from './pdf/library.ts';
import { bindTaskExternalReads, bindTaskRunStop, scopeDesktopTools, visibleDesktopTools } from './task-runner-host.ts';
import { buildTaskRunTools } from './task-runner-tools.ts';
import { buildTaskTools } from './tasks/tools.ts';
import type { TaskService } from './tasks/service.ts';
import { buildPluginLayerTools, buildPluginTool, describePluginGuidance } from './plugins/tools.ts';
import { buildPluginCredentialTool } from './plugins/credential-tool.ts';
import type { PluginSecretRefs } from './secret-refs.ts';
import type { CredentialTools } from './external-mcp-elicitation.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import type { ExternalMcp } from './external-mcp.ts';
import { buildExternalMcpTools } from './external-mcp-tools.ts';
import { assistantBridge } from './assistant-bridge.ts';
import { buildChatRenderTool } from './chat-render-tool.ts';
import { bindPublicWeb } from './adapters/public-web.ts';
import { buildWebTools } from './web-tools.ts';
import type { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, usesScopedChatMcp, type DesktopRunScope } from './desktop-agent-turn-policy.ts';
import type { DesktopNotesWiring } from './notes-wiring.ts';
import type { DesktopMemory } from './memory-wiring.ts';
import { buildWorkspaceSectionTool } from './workspace-tools.ts';
import { buildViewTools } from './views/tools.ts';
import { desktopToolsForRun } from './memory/run.ts';
import type { bindMessageTools } from './messaging-tools.ts';

type PageServices = Pick<Parameters<typeof buildViewTools>[0], 'store' | 'catalog' | 'templates' | 'records' | 'openPage'> & { editors?: EmbeddedEditors; openOffice: (route: string) => unknown };

function desktopReporter({ versions }: Pick<ErrorReporterPorts, 'versions'>) {
  return createErrorReporter({
    versions,
    ids: { newId: () => mintToolErrorId({ randomHex: ({ bytes }) => randomBytes(bytes).toString('hex') }) },
    clock: createSystemClock(),
    logger: console,
    observability: { reportError: () => {} },
    catalog: createErrorCatalog({ sentences: [], scopes: [] }),
  });
}

function bindDesktopExecutor({ startupToolIds, onLifecycle }: {
  startupToolIds: (input: { runId: string }) => readonly string[]; onLifecycle: (lifecycle: RunLifecycle) => void;
}): typeof createAgentExecutor {
  return (required, options = {}) => {
    onLifecycle(required.lifecycle);
    const { mcpJsonInjection, ...unbridgedOptions } = options;
    if (!mcpJsonInjection) throw new Error('The assistant requires staged CLI configuration.');
    const unbridged = createAgentExecutor(required, unbridgedOptions);
    const isolated = createAgentExecutor(required, {
      ...unbridgedOptions,
      mcpJsonInjection: { ...mcpJsonInjection, startupToolIds },
    });
    return {
      ...isolated,
      run: (input, optional) => {
        const agent = { id: input.agentId };
        return (usesScopedChatMcp(agent) ? isolated : unbridged).run(input, optional);
      },
    };
  };
}

type DesktopPdf = { api: PdfApi; library: PdfLibrary };

type DesktopRuntime = Awaited<ReturnType<typeof createDesktopAgentRuntime>>;

function taskGuidance({ externalWritesAllowed }: DesktopRunScope) {
  const basics = ' For task work, invoke task.types first. Read the relevant skills and use commands to save records and drafts.';
  return externalWritesAllowed ? basics : basics + ' External tools are read-only. Never submit an application. Leave submission and confirmation to the user.';
}

function allowExternalWrites({ tasks }: { tasks: TaskService }) {
  return !tasks.types.list().some(({ enabled, readOnlyExternalTools }) => enabled && readOnlyExternalTools);
}

type DesktopCredentialTools = CredentialTools & { pluginRefs: PluginSecretRefs };

function desktopRegistrations({ packages, tasks, mcp, credentialTools, memory, extraTools, messageTools }: {
  packages: PluginPackages; tasks: TaskService; mcp: ExternalMcp; credentialTools: DesktopCredentialTools; memory: DesktopMemory; extraTools: ToolRegistration[];
  messageTools?: (ports: Pick<Parameters<typeof bindMessageTools>[0], 'externalWritesAllowed'>) => ToolRegistration[];
}) {
  const builtIns = [
    buildPluginTool({ packages }), buildPluginCredentialTool({ packages, mcp, ...credentialTools }),
    ...buildPluginLayerTools({ packages }), ...buildTaskTools({ tasks }), ...memory.tools, ...extraTools,
  ];
  return (ports: Pick<Parameters<typeof buildExternalMcpTools>[0], 'externalWritesAllowed' | 'taskRead'>) =>
    [...buildExternalMcpTools({ mcp, ...ports, credentials: credentialTools }),
      ...(messageTools?.({ externalWritesAllowed: ports.externalWritesAllowed ?? (() => false) }) ?? []), ...builtIns];
}

function allowChatPdf({ scope, id, pdf, library }: { scope: DesktopRunScope | null; id: string; pdf: DesktopPdf; library?: DesktopLibrary }) {
  if (scope?.pdfFileIds?.includes(id) && pdf.library.isShared({ id })) return true;
  const approved = scope?.approvedFileIds;
  if (approved?.includes(id)) return true;
  return allowLinkedPdf({ scope, id, library });
}

function allowLinkedPdf({ scope, id, library }: { scope: DesktopRunScope | null; id: string; library?: DesktopLibrary }) {
  const chatId = scope?.libraryChatId;
  if (!chatId || !library) return false;
  try {
    const item = visibleItem({ library: library.library, chatId, reference: `LIB:${id}` });
    return Boolean(item.source === 'pdf-draft' || scope.attachedFileIds?.includes(id));
  } catch { return false; }
}

function chatEffectTools({ scopeOf, library, views }: {
  scopeOf: (input: { runId: string }) => DesktopRunScope | null; library?: DesktopLibrary; views?: PageServices;
}) {
  const read = bindPublicWeb({});
  const chatForRun = (runId: string) => scopeOf({ runId })?.libraryChatId;
  const activeViewForRun = (runId: string) => scopeOf({ runId })?.activeViewId;
  const allowedImage = (runId: string, reference: string) => {
    const chatId = chatForRun(runId);
    if (!chatId || !library) return false;
    try { return visibleItem({ library: library.library, chatId, reference, approved: scopeOf({ runId })?.approvedFileIds }).kind === 'image'; }
    catch { return false; }
  };
  const allowedSource = (runId: string, reference: string) => {
    if (reference.startsWith('DOC:')) return scopeOf({ runId })?.documentRefs?.includes(reference) === true;
    const chatId = chatForRun(runId);
    if (!chatId || !library) return false;
    try { return Boolean(visibleItem({ library: library.library, chatId, reference, approved: scopeOf({ runId })?.approvedFileIds })); }
    catch { return false; }
  };
  return [
    buildChatRenderTool({
      surfaces: ({ runId }) => chatForRun(runId) ? scopeOf({ runId })?.surfaces ?? [] : undefined,
      allowedImage: ({ runId, reference }) => allowedImage(runId, reference),
    }),
    buildWorkspaceSectionTool(scopeOf),
    ...(views ? buildViewTools({ ...views, chatForRun, allowedImage, allowedSource, activeViewForRun }) : []),
    ...(views?.editors ? buildEmbeddedTools({ ...views, editors: views.editors, chatForRun, activeViewForRun, activeOfficeForRun: (id) => scopeOf({ runId: id })?.activeOfficeId, selectionForRun: (id) => scopeOf({ runId: id })?.assistantContext?.object }) : []),
    ...(library ? mediaTools({ scopeOf, ...library }) : []),
    ...buildWebTools({ read, active: (input) => Boolean(scopeOf(input)?.libraryChatId),
      log: ({ runId, origin, status }) => console.info('[difm] public GET', { runId, origin, status }) }),
  ];
}

type ToolPorts = {
  registry: DesktopRegistry; mcp: ExternalMcp;
  registrations: ReturnType<typeof desktopRegistrations>; externalWritesAllowed: () => boolean; pdf?: DesktopPdf; notes?: DesktopNotesWiring;
  tasks: TaskService; packages: PluginPackages; stop: ReturnType<typeof bindTaskRunStop>; library?: DesktopLibrary; views?: PageServices;
  libraryTools: (input: Pick<Parameters<typeof buildLibraryTools>[0], 'chatForRun' | 'approvedFiles'>) => ReturnType<typeof buildLibraryTools>;
};

function domainTools({ registrations, externalWritesAllowed, pdf, notes, libraryTools, tasks, packages, stop, library, views, scopeOf }: ToolPorts & {
  scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  const chatForRun = ({ runId }: { runId: string }) => scopeOf({ runId })?.libraryChatId;
  return [
    ...chatEffectTools({ scopeOf, library, views }),
    ...registrations({ externalWritesAllowed: ({ runId }) => scopeOf({ runId })?.externalWritesAllowed === true && externalWritesAllowed(),
      taskRead: bindTaskExternalReads({ scopeOf, runner: tasks.runner }) }),
    ...libraryTools({ chatForRun, approvedFiles: (input) => scopeOf(input)?.approvedFileIds }),
    ...(notes?.buildTools({ scopeOf }) ?? []),
    ...(pdf ? buildPdfTools({ ...pdf, chatForRun, allowed: ({ runId, id }) => allowChatPdf({ scope: scopeOf({ runId }), id, pdf, library }) }) : []),
    ...buildTaskRunTools({ tasks, packages, taskScope: (input) => scopeOf(input)?.task, stop }),
  ];
}

function bindCommandSurface(ports: ToolPorts, scopeOf: Parameters<typeof domainTools>[0]['scopeOf']) {
  const [render, ...domain] = domainTools({ ...ports, scopeOf });
  for (const tool of domain) {
    const definition = legacyCommand(tool, ports.mcp);
    if (definition) ports.registry.register(definition);
  }
  const tools = buildCommandTools({ registry: ports.registry, scopeOf, installedKeywords: ports.packages.catalog.installedKeywords });
  return [...(render ? scopeDesktopTools({ scopeOf, tools: [render] }) : []), ...tools];
}

function bindDesktopTools(ports: ToolPorts) {
  let lookupScope: Parameters<typeof domainTools>[0]['scopeOf'] = () => null;
  const registrations = bindCommandSurface(ports, (input) => lookupScope(input));
  const toolIds = registrations.map(({ descriptor }) => descriptor.id);
  const catalog = desktopCatalog({ list: () => registrations.map(({ descriptor }) => descriptor) });
  const startupToolIds = ({ runId }: { runId: string }) => {
    const scope = lookupScope({ runId });
    const visible = visibleDesktopTools({ scope, toolIds });
    return scope?.task ? visible : desktopToolsForRun({ profile: scope?.toolProfile, toolIds: visible });
  };
  const tools: AssistantHostRequired<DesktopRunScope, null, ChatMessage>['tools'] = {
    build: ({ scopeOf }) => {
      lookupScope = scopeOf;
      return registrations;
    },
    catalog: () => catalog,
    executorOptions: { delegate: { onAuthorize: ({ tool, run }) => startupToolIds({ runId: run.id }).includes(tool.id) ? 'allow' : 'deny' } },
    auditListDescription: 'Desktop tool audit (not exposed over IPC or HTTP).',
  };
  return { tools, toolIds, startupToolIds };
}

type MessageTools = Parameters<typeof desktopRegistrations>[0]['messageTools'];

function startHost({ registry, runtime, userData, appVersion, conversations, eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, extraTools, views, messageTools }: {
  registry: DesktopRegistry; tasks: TaskService; credentialTools: DesktopCredentialTools; mcp: ExternalMcp; pdf?: DesktopPdf; memory: DesktopMemory; notes?: DesktopNotesWiring; library?: DesktopLibrary; views?: PageServices; extraTools: ToolRegistration[]; packages: PluginPackages; runtime: DesktopRuntime; userData: string; appVersion: string; conversations: ChatDatabasePorts['conversations']; eventLog: EventLog;
  messageTools?: MessageTools;
}) {
  const externalWritesAllowed = () => allowExternalWrites({ tasks });
  const registrations = desktopRegistrations({ mcp, packages, tasks, memory, credentialTools, extraTools, messageTools });
  const libraryTools = (access: Pick<Parameters<typeof buildLibraryTools>[0], 'chatForRun' | 'approvedFiles'>) =>
    library ? [...buildLibraryTools({ ...library, tasks, packages, ...access }), ...buildSheetTools({ ...library, ...access })] : [];
  let lifecycle: RunLifecycle | undefined;
  const stop = bindTaskRunStop({ lifecycle: () => lifecycle });
  const { tools, toolIds, startupToolIds } = bindDesktopTools({ registry, mcp, registrations, externalWritesAllowed, pdf, notes, libraryTools, tasks, packages, stop, library, views });
  return createAssistantHost<DesktopRunScope, null, ChatMessage>({
    app: assistantBridge,
    identity: { principal: { id: 'desktop-operator', roles: ['owner'] }, contextRef: 'desktop-chat', auditWorkspaceId: 'difm' },
    run: {
      workDir: path.join(userData, 'chat-work'),
      ensureDirectory: async ({ path }) => { await mkdir(path, { recursive: true }); },
      eventLog,
      lifecycleOptions: {},
      hostEnv: runtime.hostEnv,
      runtime: runtime.execution,
      agentRuntime: runtime.bindings,
      executorOptions: {},
    },
    tools,
    conversations,
    credentials: createNodeCredentialCrypto({}),
    mcp: {
      launch: {
        command: process.execPath, args: [fileURLToPath(import.meta.resolve('@jini-ai/mcp/bin'))],
        env: { ELECTRON_RUN_AS_NODE: '1' },
      },
      prepare: () => {},
    },
    turn: bindDesktopTurnPolicy({ readPath: runtime.readPath, toolIds, memoryDigest: memory.digest, allowExternalWrites: externalWritesAllowed,
      skillInstructions: (prompt, scopedTools) => selectedSkillInstructions(packages, prompt, scopedTools),
      isPdfShared: pdf?.library.isShared, pluginGuidance: (scope) => describePluginGuidance({ packages }) + taskGuidance(scope) + embeddedGuidance + (library ? libraryGuidance + sheetGuidance : '') }),
    diagnostics: {
      versions: { app: appVersion, jini: '0.7.4' },
      createReporter: desktopReporter,
      redact: ({ text }) => redactSecrets({ input: text }),
      startFailureMessage: 'The selected agent could not start. Check its CLI installation and login.',
    },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(10_000), dispose: () => {} }) },
  }, { makeAgentExecutor: bindDesktopExecutor({ startupToolIds, onLifecycle: (value) => { lifecycle = value; } }) })
    .then((host) => {
      if (!lifecycle) throw new Error('The assistant run lifecycle is unavailable.');
      return { host, finishRun: lifecycle.finish };
    });
}

export async function createDesktopChat({ registry, userData, appVersion, readyRuntime, conversations, eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, views, extraTools = [], messageTools }: {
  registry: DesktopRegistry; userData: string; appVersion: string; readyRuntime: Promise<DesktopRuntime>; mcp: ExternalMcp; packages: PluginPackages; tasks: TaskService; credentialTools: DesktopCredentialTools; pdf?: DesktopPdf; memory: DesktopMemory; notes?: DesktopNotesWiring; library?: DesktopLibrary;
  conversations: ChatDatabasePorts['conversations']; eventLog: Promise<EventLog>; views?: PageServices; extraTools?: ToolRegistration[]; messageTools?: MessageTools;
}) {
  const runtime = await readyRuntime;
  try {
    await packages.ready;
    const { host, finishRun } = await startHost({ registry, runtime, userData, appVersion, conversations, eventLog: await eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, extraTools, views, messageTools });
    return {
      host, finishRun,
      isAgentInstalled: runtime.isAgentInstalled,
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
