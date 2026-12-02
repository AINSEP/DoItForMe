import { describeLearnedSkills } from './plugins/learned-skill-tool.ts';
import type { SkillLearningStore } from './plugins/skill-learning-store.ts';
import { fastApiId } from '../contracts/fast-api.ts';
import { bindFastApiExecutor } from './fast-api-executor.ts';
import type { FastApiKeys } from './fast-api-keys.ts';
import type { PdfApi } from '@difm/pdf';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redactSecrets, type ToolRegistration } from '@jini-ai/core';
import { createErrorCatalog } from '@jini-ai/core/errors/catalog';
import { mintToolErrorId } from '@jini-ai/core/errors/error-id';
import { createErrorReporter, type ErrorReporterPorts } from '@jini-ai/core/errors/reporter';
import { createAgentExecutor, type EventLog } from '@jini-ai/daemon';
import { createAssistantHost, type AssistantHost, type AssistantHostRequired } from '@jini-ai/daemon/host';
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
import { buildChatRenderTool, chartToolCatalog } from './chat-render-tool.ts';
import { bindPublicWeb } from './adapters/public-web.ts';
import { buildWebTools } from './web-tools.ts';
import type { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';
import { bindDesktopTurnPolicy, usesScopedChatMcp, type DesktopRunScope } from './desktop-agent-turn-policy.ts';
import type { DesktopNotesWiring } from './notes-wiring.ts';
import type { DesktopMemory } from './memory-wiring.ts';
import { buildWorkspaceSectionTool } from './workspace-tools.ts';
import { buildViewTools } from './views/tools.ts';
import type { ViewStore } from './views/store.ts';
import { desktopToolsForRun } from './memory/run.ts';
import type { bindMessageTools } from './messaging-tools.ts';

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

function bindDesktopExecutor({ startupToolIds, catalog, fastApi }: { startupToolIds: (input: { runId: string }) => readonly string[];
  catalog: Parameters<typeof bindFastApiExecutor>[0]['catalog']; fastApi?: FastApiKeys }): typeof createAgentExecutor {
  return (required, options = {}) => {
    const { mcpJsonInjection, ...unbridgedOptions } = options;
    if (!mcpJsonInjection) throw new Error('The assistant requires staged CLI configuration.');
    const unbridged = createAgentExecutor(required, unbridgedOptions);
    const isolated = createAgentExecutor(required, {
      ...unbridgedOptions,
      mcpJsonInjection: { ...mcpJsonInjection, startupToolIds },
    });
    const fast = fastApi && bindFastApiExecutor({ keys: fastApi, lifecycle: required.lifecycle, bridge: mcpJsonInjection, catalog });
    return {
      ...isolated,
      run: (input, optional) => {
        if (input.agentId === fastApiId && fast) return fast(input, optional);
        const agent = { id: input.agentId };
        return (usesScopedChatMcp(agent) ? isolated : unbridged).run(input, optional);
      },
    };
  };
}

type DesktopPdf = { api: PdfApi; library: PdfLibrary };

type DesktopRuntime = Awaited<ReturnType<typeof createDesktopAgentRuntime>>;

function taskGuidance({ externalWritesAllowed }: DesktopRunScope) {
  const basics = ' For task work, start with list_task_types. Read the relevant skills and use typed task tools to save records and drafts.';
  return externalWritesAllowed ? basics : basics + ' External tools are read-only. Leave external writes and confirmation to the user.';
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
  if (!scope) return false;
  if (scope.pdfFileIds?.includes(id) && pdf.library.isShared({ id })) return true;
  const { libraryChatId: chatId, attachedFileIds } = scope;
  if (!chatId || !library) return false;
  try {
    const item = visibleItem({ library: library.library, chatId, reference: `LIB:${id}` });
    const attachedOrDraft = attachedFileIds?.includes(id) || item.source === 'pdf-draft';
    return Boolean(attachedOrDraft);
  } catch { return false; }
}

function chatEffectTools({ scopeOf, library, views }: {
  scopeOf: (input: { runId: string }) => DesktopRunScope | null; library?: DesktopLibrary; views?: ViewStore;
}) {
  const read = bindPublicWeb({});
  const chatForRun = (runId: string) => scopeOf({ runId })?.libraryChatId;
  const allowedImage = (runId: string, reference: string) => {
    const chatId = chatForRun(runId);
    if (!chatId || !library) return false;
    try { return visibleItem({ library: library.library, chatId, reference }).kind === 'image'; }
    catch { return false; }
  };
  return [
    buildChatRenderTool({
      surfaces: ({ runId }) => chatForRun(runId) ? scopeOf({ runId })?.surfaces ?? [] : undefined,
      allowedImage: ({ runId, reference }) => allowedImage(runId, reference),
    }),
    buildWorkspaceSectionTool(scopeOf),
    ...(views ? buildViewTools({ store: views, chatForRun, allowedImage,
      activeViewForRun: (runId) => scopeOf({ runId })?.activeViewId }) : []),
    ...buildWebTools({ read, active: (input) => Boolean(scopeOf(input)?.libraryChatId),
      log: ({ runId, origin, status }) => console.info('[difm] public GET', { runId, origin, status }) }),
  ];
}

function bindDesktopTools({ registrations, externalWritesAllowed, pdf, notes, libraryTools, tasks, packages, stop, library, views }: {
  registrations: ReturnType<typeof desktopRegistrations>; externalWritesAllowed: () => boolean; pdf?: DesktopPdf; notes?: DesktopNotesWiring;
  tasks: TaskService; packages: PluginPackages; stop: ReturnType<typeof bindTaskRunStop>; library?: DesktopLibrary; views?: ViewStore;
  libraryTools: (input: Pick<Parameters<typeof buildLibraryTools>[0], 'chatForRun'>) => ReturnType<typeof buildLibraryTools>;
}) {
  const pdfDescriptors = pdf ? buildPdfTools({ ...pdf, allowed: () => false }) : [];
  const taskDescriptors = buildTaskRunTools({ tasks, packages, taskScope: () => undefined, stop });
  const descriptors = [...chatEffectTools({ scopeOf: () => null, library, views }), ...registrations({ externalWritesAllowed }), ...pdfDescriptors, ...taskDescriptors, ...libraryTools({ chatForRun: () => undefined }), ...(notes?.buildTools({ scopeOf: () => null }) ?? [])].map(({ descriptor }) => descriptor);
  const toolIds = descriptors.map(({ id }) => id);
  const externalDescriptors = descriptors.slice(1).map((descriptor) => ({ ...descriptor, description: descriptor.description ?? descriptor.id, source: 'desktop' }));
  let lookupScope: (input: { runId: string }) => DesktopRunScope | null = () => null;
  const startupToolIds = ({ runId }: { runId: string }) => {
    const scope = lookupScope({ runId });
    if (scope?.skillLearning) return [];
    const visible = visibleDesktopTools({ scope, toolIds });
    return scope?.task ? visible : desktopToolsForRun({ profile: scope?.toolProfile, toolIds: visible });
  };
  const tools: AssistantHostRequired<DesktopRunScope, null, ChatMessage>['tools'] = {
    build: ({ scopeOf }) => {
      lookupScope = scopeOf;
      const chatForRun = ({ runId }: { runId: string }) => scopeOf({ runId })?.libraryChatId;
      return [...scopeDesktopTools({ scopeOf, tools: [
        ...chatEffectTools({ scopeOf, library, views }),
        ...registrations({ externalWritesAllowed: ({ runId }) => scopeOf({ runId })?.externalWritesAllowed === true && externalWritesAllowed(),
          taskRead: bindTaskExternalReads({ scopeOf, runner: tasks.runner }) }),
        ...libraryTools({ chatForRun }),
        ...(notes?.buildTools({ scopeOf }) ?? []),
        ...(pdf ? buildPdfTools({ ...pdf, chatForRun, allowed: ({ runId, id }) => allowChatPdf({ scope: scopeOf({ runId }), id, pdf, library }) }) : []),
      ] }), ...buildTaskRunTools({ tasks, packages, taskScope: (input) => scopeOf(input)?.task, stop })];
    },
    catalog: () => ({
      describe: ({ id }) => chartToolCatalog.describe({ id }) ?? externalDescriptors.find((tool) => tool.id === id) ?? null,
      search: ({ query }) => [...chartToolCatalog.search({ query }), ...externalDescriptors
        .filter(({ description, id }) => `${id} ${description}`.toLowerCase().includes(query.toLowerCase()))
        .map((tool) => ({ ...tool, score: 1 }))],
    }),
    executorOptions: { delegate: { onAuthorize: ({ tool, run }) => startupToolIds({ runId: run.id }).includes(tool.id) ? 'allow' : 'deny' } },
    auditListDescription: 'Desktop tool audit (not exposed over IPC or HTTP).',
  };
  const catalog = ({ runId }: { runId: string }) => {
    const ids = new Set(startupToolIds({ runId }));
    return descriptors.filter(({ id }) => ids.has(id));
  };
  return { tools, toolIds, startupToolIds, catalog };
}

type MessageTools = Parameters<typeof desktopRegistrations>[0]['messageTools'];

function startHost({ runtime, userData, appVersion, conversations, eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, extraTools, views, messageTools, fastApi, skills }: {
  tasks: TaskService; credentialTools: DesktopCredentialTools; mcp: ExternalMcp; pdf?: DesktopPdf; memory: DesktopMemory; notes?: DesktopNotesWiring; library?: DesktopLibrary; views?: ViewStore; extraTools: ToolRegistration[]; packages: PluginPackages; runtime: DesktopRuntime; userData: string; appVersion: string; conversations: ChatDatabasePorts['conversations']; eventLog: EventLog;
  messageTools?: MessageTools; fastApi?: FastApiKeys; skills?: SkillLearningStore;
}) {
  const externalWritesAllowed = () => allowExternalWrites({ tasks });
  const registrations = desktopRegistrations({ mcp, packages, tasks, memory, credentialTools, extraTools, messageTools });
  const libraryTools = ({ chatForRun }: Pick<Parameters<typeof buildLibraryTools>[0], 'chatForRun'>) =>
    library ? [...buildLibraryTools({ ...library, tasks, packages, chatForRun }), ...buildSheetTools({ ...library, chatForRun })] : [];
  let lifecycle: AssistantHost<DesktopRunScope>['lifecycle'] | undefined;
  const stop = bindTaskRunStop({ lifecycle: () => lifecycle });
  const { tools, toolIds, startupToolIds, catalog } = bindDesktopTools({ registrations, externalWritesAllowed, pdf, notes, libraryTools, tasks, packages, stop, library, views });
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
      isPdfShared: pdf?.library.isShared, pluginGuidance: (scope) => describePluginGuidance({ packages }) + describeLearnedSkills({ skills })
        + (scope.scheduled || scope.channelMessage ? '' : taskGuidance(scope) + (library ? libraryGuidance + sheetGuidance : '')) }),
    diagnostics: {
      versions: { app: appVersion, jini: '0.7.3-next.3' },
      createReporter: desktopReporter,
      redact: ({ text }) => redactSecrets({ input: text }),
      startFailureMessage: 'The selected agent could not start. Check its CLI installation and login.',
    },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(10_000), dispose: () => {} }) },
  }, { makeAgentExecutor: bindDesktopExecutor({ startupToolIds, catalog, fastApi }) }).then((host) => { lifecycle = host.lifecycle; return host; });
}

export async function createDesktopChat({ userData, appVersion, readyRuntime, conversations, eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, views, extraTools = [], messageTools, fastApi, skills }: {
  userData: string; appVersion: string; readyRuntime: Promise<DesktopRuntime>; mcp: ExternalMcp; packages: PluginPackages; tasks: TaskService; credentialTools: DesktopCredentialTools; pdf?: DesktopPdf; memory: DesktopMemory; notes?: DesktopNotesWiring; library?: DesktopLibrary;
  conversations: ChatDatabasePorts['conversations']; eventLog: Promise<EventLog>; views?: ViewStore; extraTools?: ToolRegistration[]; messageTools?: MessageTools; fastApi?: FastApiKeys; skills?: SkillLearningStore;
}) {
  const runtime = await readyRuntime;
  try {
    await packages.ready;
    const host = await startHost({ runtime, userData, appVersion, conversations, eventLog: await eventLog, mcp, packages, tasks, pdf, memory, notes, credentialTools, library, extraTools, views, messageTools, fastApi, skills });
    return {
      host,
      supportsFastModel: fastApi?.supports,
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
